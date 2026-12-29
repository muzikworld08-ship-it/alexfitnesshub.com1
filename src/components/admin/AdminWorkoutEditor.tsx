import React, { useState, useMemo, useEffect, useDeferredValue } from "react";
import { useApp } from "../../context/AppContext";
import { Exercise } from "../../data/exercises";
import { findExistingExerciseByGif, formatWorkoutExistsError, normalizeGifUrlForComparison } from "../../utils/exerciseHydration";
import UnifiedExerciseMedia from "../UnifiedExerciseMedia";
import { 
  Plus, Edit3, Trash2, Search, Filter, Check, X, Dumbbell, 
  Sparkles, Image as ImageIcon, Save, RefreshCw, AlertCircle, 
  CheckCircle2, Layers, Flame, ArrowUpDown, ChevronRight, Eye,
  LayoutGrid, Table as TableIcon, CheckSquare, ShieldCheck, Video,
  SlidersHorizontal, Upload, ExternalLink, RotateCcw, Heart, Users, Repeat
} from "lucide-react";
import AdminWorkoutChallengeEngine from "./AdminWorkoutChallengeEngine";
import { uploadMediaToCloudWithHash } from "../../utils/mediaStorageService";
import { AssetManifestService } from "../../services/AssetManifestService";
import { purgeRestrictedHomeWorkouts, PurgeRestrictedHomeResult } from "../../utils/adminWorkoutCleaner";
import DeleteWorkoutConfirmModal, { DeleteWorkoutTarget } from "./DeleteWorkoutConfirmModal";
import { resetAndCleanAllProgramSplits } from "../../utils/dynamicWorkoutEngine";
import { getScheduleOverrides, setScheduleOverridesFromAdmin } from "../../utils/scheduleOverridesStore";
import { findExerciseUsageAcrossPrograms, removeExerciseFromAllLevelStorage } from "../../services/challengeLevelStorage";
import { auth, fetchWithFirebaseAuth } from "../../lib/firebase";
import { 
  STRONG_MEN_EXERCISE_BLOCKLIST, 
  isWomenWorkoutEligibleExercise, 
  isExplicitlyMarkedWomenWorkout 
} from "../../data/womenConfidenceProgramData";
import {
  FORM_INSTRUCTIONS_LABEL,
  FORM_INSTRUCTIONS_PLACEHOLDER,
  FORM_INSTRUCTIONS_MAX_LENGTH,
  clampFormInstructionsInput,
  formatFormInstructionsCounter,
  sanitizeFormInstructions
} from "../../utils/formInstructions";

const CATEGORIES = [
  "All",
  "Chest",
  "Back",
  "Biceps",
  "Triceps",
  "Legs",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
  "Stretching & Mobility",
  "Full Body",
  "Gym Workouts",
  "Home Workouts",
  "Mobility & Recovery",
  "Functional & Calisthenics"
];

const DIFFICULTIES = ["All", "Beginner", "Intermediate", "Advanced"];

const MUSCLE_OPTIONS = [
  "Chest", "Back", "Biceps", "Triceps", "Shoulders", "Quads", "Hamstrings", "Glutes", "Abs/Core", "Calves", "Full Body", "Mobility", "Hip Flexors", "Spine"
];

const EQUIPMENT_OPTIONS = [
  "Dumbbells", "Barbell", "Cable", "Machine", "Resistance Bands", "Bodyweight", "Kettlebell", "Pull-up Bar", "Mat", "None"
];

const GOAL_OPTIONS = [
  "Build Muscle", "Lose Weight", "Build Abs", "Build Glutes", "Get Stronger", "Improve Fitness", "Beginner Fitness", "Home Fitness"
];

const WOMEN_CATEGORY_OPTIONS = [
  "Full Body Tone", "Glute & Lower Body Shaping", "Upper Body Sculpt", "Core & Waist Slimming", "Walking & Running", "Restorative Mobility & Recovery"
];

const PROGRAM_OPTIONS = [
  "90 Days Immortal Challenge",
  "Women Confidence Program (180 Days)",
  "5-Month Belly Fat Shred System",
  "180 Day Home Workout Challenge",
  "Hybrid Warrior 180",
  "Challenge Slot 6 (Custom)",
  "Posture Correction Challenge",
  "Gym Hypertrophy & Muscle Density",
  "90 Day Lean Muscle Challenge",
  "90 Day Fat Burning Challenge",
  "90 Day Body Transformation Challenge",
  "90 Day Athletic Performance Challenge",
  "90 Day Strength Challenge",
  "90 Day Home Fitness Challenge",
  "90 Day Six Pack & Core Challenge",
  "Cardio, Calisthenics & Military Fitness",
  "Lifestyle Fitness Academy"
];

export default function AdminWorkoutEditor() {
  const {
    exercises,
    allChallenges,
    editExercise,
    addWorkout,
    setOptimisticExercise,
    removeOptimisticExercise,
    deleteWorkout,
    restoreDeletedExercise,
    uploadExerciseMedia,
    getAdminHeaders
  } = useApp();

  const availableProgramOptions = useMemo(() => {
    const customTitles = (allChallenges || [])
      .map((c: any) => c?.title)
      .filter((t: any): t is string => typeof t === "string" && t.trim().length > 0);
    return Array.from(new Set([...PROGRAM_OPTIONS, ...customTitles]));
  }, [allChallenges]);

  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedDifficulty, setSelectedDifficulty] = useState("All");
  const [selectedProgram, setSelectedProgram] = useState("All");
  const [premiumFilter, setPremiumFilter] = useState<"All" | "Premium" | "Free">("All");
  const [audienceFilter, setAudienceFilter] = useState<"All" | "Women" | "Unisex" | "Men">("All");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [visibleCount, setVisibleCount] = useState(30);
  const [sortBy, setSortBy] = useState<"name" | "category" | "difficulty" | "customMedia">("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [adminWorkoutSubTab, setAdminWorkoutSubTab] = useState<"catalog" | "schedules">("catalog");

  const [isUpdatingAudience, setIsUpdatingAudience] = useState(false);

  useEffect(() => {
    setVisibleCount(30);
  }, [deferredSearchQuery, selectedCategory, selectedDifficulty, selectedProgram, premiumFilter, audienceFilter, sortBy, sortOrder, viewMode]);

  // Admin Audience Designation: Unisex, Men, or Women
  const handleSetAudience = async (ex: Exercise, newSuitability: "Unisex" | "Men" | "Women") => {
    const isWomen = newSuitability === "Women";
    const newWomenCats = isWomen 
      ? (ex.womenCategories && ex.womenCategories.length > 0 ? ex.womenCategories : ["Full Body Tone", "Glute & Lower Body Shaping"])
      : [];
    const existingProgs = ex.programAssignments || [];
    const newProgs = isWomen
      ? Array.from(new Set([...existingProgs, "Women Confidence Program (180 Days)"]))
      : existingProgs.filter(p => !p.toLowerCase().includes("women"));

    try {
      await editExercise(ex.id, {
        genderSuitability: newSuitability,
        womenCategories: newWomenCats,
        programAssignments: newProgs
      });
    } catch (e: any) {
      console.error("Set workout audience error:", e);
    }
  };

  const [audienceNotice, setAudienceNotice] = useState<string | null>(null);

  // One-click batch remove female tag from all workouts allowing admin to manage universally
  const handleRemoveFemaleFromAll = async () => {
    const femaleExercises = exercises.filter(
      ex => ex.genderSuitability === "Women" || (Array.isArray(ex.womenCategories) && ex.womenCategories.length > 0)
    );
    if (femaleExercises.length === 0) {
      setAudienceNotice("All workouts are already set to Unisex or Men. No female tags found.");
      setTimeout(() => setAudienceNotice(null), 4000);
      return;
    }

    setIsUpdatingAudience(true);
    setAudienceNotice(`Updating ${femaleExercises.length} workouts to Unisex...`);
    try {
      for (const ex of femaleExercises) {
        await editExercise(ex.id, {
          genderSuitability: "Unisex",
          womenCategories: [],
          programAssignments: (ex.programAssignments || []).filter(p => !p.toLowerCase().includes("women"))
        });
      }
      setAudienceNotice(`Success! Removed female tags from ${femaleExercises.length} workouts. All are now Unisex.`);
    } catch (err: any) {
      console.error("Batch update error:", err);
      setAudienceNotice("Error updating workouts: " + (err?.message || "Internal error"));
    } finally {
      setIsUpdatingAudience(false);
      setTimeout(() => setAudienceNotice(null), 6000);
    }
  };

  // Archived / Deleted Exercises Recovery State
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [archivedExercises, setArchivedExercises] = useState<any[]>([]);
  const [isLoadingArchived, setIsLoadingArchived] = useState(false);
  const [restoringDocId, setRestoringDocId] = useState<string | null>(null);

  const loadArchivedExercises = async () => {
    setIsLoadingArchived(true);
    try {
      const res = await fetchWithFirebaseAuth("/api/exercises/archived", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && Array.isArray(data.archived)) {
        setArchivedExercises(data.archived);
      } else {
        setCloudErrorMsg(data?.error || "Could not load archived exercises.");
      }
    } catch (err: any) {
      setCloudErrorMsg(err?.message || "Failed loading archived exercises.");
    } finally {
      setIsLoadingArchived(false);
    }
  };

  const handleRestoreArchivedExercise = async (item: any) => {
    const docId = item?.docId || item?.id;
    if (!docId) return;
    setRestoringDocId(docId);
    try {
      const res = await restoreDeletedExercise(docId, item?.name);
      if (res.success) {
        setArchivedExercises(prev => prev.filter(a => (a.docId || a.id) !== docId));
        setAudienceNotice(`Restored "${item?.name || docId}" back to the active exercise catalog.`);
        setTimeout(() => setAudienceNotice(null), 4500);
      } else {
        setCloudErrorMsg(res.error || "Failed to restore archived exercise.");
      }
    } catch (err: any) {
      setCloudErrorMsg(err?.message || "Error restoring exercise.");
    } finally {
      setRestoringDocId(null);
    }
  };

  // Custom Delete Modal Confirmation State
  const [deleteModalTarget, setDeleteModalTarget] = useState<DeleteWorkoutTarget | null>(null);
  const [isDeletingWorkout, setIsDeletingWorkout] = useState(false);

  const handleConfirmDeleteWorkout = async (targetParam?: DeleteWorkoutTarget | null) => {
    const target = targetParam || deleteModalTarget;
    if (!target) return;
    const targetId = target.id;
    const targetName = target.name;
    // Dismiss modal immediately so the UI remains fast and responsive
    setDeleteModalTarget(null);
    setIsDeletingWorkout(true);
    try {
      const ok = await deleteWorkout(targetId, targetName);
      // Also remove from any new per-level drill storage documents
      await removeExerciseFromAllLevelStorage(targetId, targetName).catch(() => 0);
      if (!ok) {
        setCloudErrorMsg(`Warning: "${targetName}" removal could not be confirmed in Cloud Firestore.`);
      } else {
        setAudienceNotice(`Archived "${targetName}" and removed from active workout library. Use "Archived / Deleted" to restore anytime.`);
        setTimeout(() => setAudienceNotice(null), 4500);
      }
    } catch (e: any) {
      console.error("Failed deleting workout:", e);
      setCloudErrorMsg("Error deleting workout: " + (e?.message || "Internal server error"));
    } finally {
      setIsDeletingWorkout(false);
    }
  };

  // Admin Utility: Purge Restricted Home Workouts (Barbells / Dumbbells in Home)
  const [isPurgingHome, setIsPurgingHome] = useState(false);
  const [purgeStatusText, setPurgeStatusText] = useState("");
  const [purgeResult, setPurgeResult] = useState<PurgeRestrictedHomeResult | null>(null);
  const [pendingMaintenanceAction, setPendingMaintenanceAction] = useState<"purge_home" | "reset_all" | null>(null);

  const handleRunHomeAuditPurge = async (confirmed = false) => {
    if (!confirmed) {
      setPendingMaintenanceAction("purge_home");
      return;
    }
    setPendingMaintenanceAction(null);
    setIsPurgingHome(true);
    setPurgeStatusText("Scanning exercises across database...");
    try {
      const headers = await getAdminHeaders().catch(() => ({}));
      const res = await purgeRestrictedHomeWorkouts((msg) => setPurgeStatusText(msg), headers);
      setPurgeResult(res);
    } catch (err: any) {
      setCloudErrorMsg("Purge error: " + (err?.message || "Unknown error"));
    } finally {
      setIsPurgingHome(false);
      setPurgeStatusText("");
    }
  };

  // One-Click Clean & Reset All Program Workouts
  const [isResettingPrograms, setIsResettingPrograms] = useState(false);
  const [cloudErrorMsg, setCloudErrorMsg] = useState<string | null>(null);

  const handleResetAndCleanAllPrograms = async (confirmed = false) => {
    if (!confirmed) {
      setPendingMaintenanceAction("reset_all");
      return;
    }
    setPendingMaintenanceAction(null);

    setIsResettingPrograms(true);
    try {
      const overrides = getScheduleOverrides();
      const cleanRes = resetAndCleanAllProgramSplits(exercises || [], overrides);
      
      // Save locally & broadcast
      setScheduleOverridesFromAdmin(cleanRes.updatedOverrides);

      const res = await fetchWithFirebaseAuth("/api/admin/programs/reset-and-clean-all-programs", {
        method: "POST",
        body: JSON.stringify({
          allOverrides: cleanRes.updatedOverrides,
          stats: cleanRes.stats
        })
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok || resData?.cloudSaved === false) {
        setCloudErrorMsg("Saved on this server only. NOT permanent. Check Firestore quota/logs.");
      } else {
        setCloudErrorMsg(null);
        setAudienceNotice(`Cleaned ${cleanRes.stats.totalProgramsCleaned} programs (${cleanRes.stats.totalMismatchesRemoved} mismatched drills removed, 10 drills/day cap enforced).`);
        setTimeout(() => setAudienceNotice(null), 5000);
      }
    } catch (err: any) {
      setCloudErrorMsg("Error resetting programs: " + (err?.message || "Unknown error"));
    } finally {
      setIsResettingPrograms(false);
    }
  };

  // Add Modal State
  const INITIAL_NEW_WORKOUT: Partial<Exercise> = {
    name: "",
    recommendedSets: "3-4",
    recommendedReps: "10-12",
    durationMinutes: 10,
    category: "Gym Workouts",
    difficulty: "Intermediate",
    muscleGroups: ["Chest"],
    equipment: ["Dumbbells"],
    locationSuitability: "Gym",
    goals: ["Build Muscle"],
    womenCategories: [],
    programAssignments: ["Gym Workout Programs"],
    isPremium: true,
    customMediaUrl: "",
    customMediaType: "image",
    maleGifUrl: "",
    femaleGifUrl: "",
    maleMediaType: "image",
    femaleMediaType: "image",
    instructions: [
      "Set up proper starting posture and brace core.",
      "Perform deliberate eccentric movement under control.",
      "Drive contraction to peak and pause for 1 second."
    ],
    formInstructions: "",
    safetyTips: ["Maintain neutral spine and controlled breathing."]
  };
  interface PendingMediaSelection {
    file: File;
    previewUrl: string;
    sha256: string;
    mediaType: "image" | "video";
  }

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newWorkout, setNewWorkout] = useState<Partial<Exercise>>(INITIAL_NEW_WORKOUT);
  const [newMediaInput, setNewMediaInput] = useState("");
  const [pendingNewFile, setPendingNewFile] = useState<PendingMediaSelection | null>(null);
  const [pendingNewMaleFile, setPendingNewMaleFile] = useState<PendingMediaSelection | null>(null);
  const [pendingNewFemaleFile, setPendingNewFemaleFile] = useState<PendingMediaSelection | null>(null);
  const isSavingNew = false;

  const handleOpenAddModal = () => {
    if (pendingNewFile?.previewUrl) URL.revokeObjectURL(pendingNewFile.previewUrl);
    if (pendingNewMaleFile?.previewUrl) URL.revokeObjectURL(pendingNewMaleFile.previewUrl);
    if (pendingNewFemaleFile?.previewUrl) URL.revokeObjectURL(pendingNewFemaleFile.previewUrl);
    setPendingNewFile(null);
    setPendingNewMaleFile(null);
    setPendingNewFemaleFile(null);
    setNewWorkout({ ...INITIAL_NEW_WORKOUT });
    setNewMediaInput("");
    setCloudErrorMsg(null);
    setIsAddModalOpen(true);
  };

  const handleCloseAddModal = (preserveBlobUrlOrEvent?: boolean | unknown) => {
    const preserveBlobUrl = preserveBlobUrlOrEvent === true;
    setIsAddModalOpen(false);
    if (!preserveBlobUrl) {
      if (pendingNewFile?.previewUrl) URL.revokeObjectURL(pendingNewFile.previewUrl);
      if (pendingNewMaleFile?.previewUrl) URL.revokeObjectURL(pendingNewMaleFile.previewUrl);
      if (pendingNewFemaleFile?.previewUrl) URL.revokeObjectURL(pendingNewFemaleFile.previewUrl);
    }
    setPendingNewFile(null);
    setPendingNewMaleFile(null);
    setPendingNewFemaleFile(null);
    setNewWorkout({ ...INITIAL_NEW_WORKOUT });
    setNewMediaInput("");
    if (!preserveBlobUrl) {
      setCloudErrorMsg(null);
    }
  };

  // Edit Modal State
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [editForm, setEditForm] = useState<Partial<Exercise>>({});
  const [pendingEditFile, setPendingEditFile] = useState<PendingMediaSelection | null>(null);
  const [pendingEditMaleFile, setPendingEditMaleFile] = useState<PendingMediaSelection | null>(null);
  const [pendingEditFemaleFile, setPendingEditFemaleFile] = useState<PendingMediaSelection | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState("");

  // Inline Quick Edit state
  const [quickEditId, setQuickEditId] = useState<string | null>(null);
  const [quickSets, setQuickSets] = useState("");
  const [quickReps, setQuickReps] = useState("");
  const [quickName, setQuickName] = useState("");
  const [isSavingQuick, setIsSavingQuick] = useState(false);

  // Memoized filter dropdown counts (single O(N) pass)
  const catalogCounts = useMemo(() => {
    let unisex = 0;
    let men = 0;
    let women = 0;
    let premium = 0;
    let free = 0;
    for (const e of exercises) {
      if (e.genderSuitability === "Women") women++;
      else if (e.genderSuitability === "Men") men++;
      else unisex++;
      if (e.isPremium) premium++;
      else free++;
    }
    return { unisex, men, women, premium, free };
  }, [exercises]);

  // Filtered and Sorted Exercises
  const filteredExercises = useMemo(() => {
    const seenIds = new Set<string>();
    const seenNameGif = new Set<string>();
    const q = deferredSearchQuery.toLowerCase().trim();
    const selCatLower = selectedCategory.toLowerCase();
    const selProgLower = selectedProgram.toLowerCase();

    const list = exercises.filter((ex) => {
      if (!ex || seenIds.has(ex.id)) return false;
      const cleanName = (ex.name || "").toLowerCase().trim();
      const normGif = normalizeGifUrlForComparison(ex.customMediaUrl || ex.gifUrl || ex.imageUrl);
      const nameGifKey = `${cleanName}::${normGif}`;
      if (seenNameGif.has(nameGifKey)) return false;
      seenIds.add(ex.id);
      seenNameGif.add(nameGifKey);

      const matchesSearch = !q || 
        ex.name.toLowerCase().includes(q) ||
        ex.id.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q) ||
        ex.muscleGroups?.some(m => m.toLowerCase().includes(q));

      const matchesCat = selectedCategory === "All" || 
        ex.category.toLowerCase().includes(selCatLower) ||
        ex.categories?.some(c => c.toLowerCase().includes(selCatLower)) ||
        ex.muscleGroups?.some(m => m.toLowerCase().includes(selCatLower));

      const matchesDiff = selectedDifficulty === "All" || ex.difficulty === selectedDifficulty;

      const matchesPrem = 
        premiumFilter === "All" ||
        (premiumFilter === "Premium" && ex.isPremium) ||
        (premiumFilter === "Free" && !ex.isPremium);

      const isWomen = isExplicitlyMarkedWomenWorkout(ex);
      const matchesAudience = 
        audienceFilter === "All" ||
        (audienceFilter === "Women" && isWomen) ||
        (audienceFilter === "Unisex" && (ex.genderSuitability === "Unisex" || (!ex.genderSuitability && !isWomen))) ||
        (audienceFilter === "Men" && ex.genderSuitability === "Men");

      const matchesProgram = selectedProgram === "All" || (
        ex.programAssignments && ex.programAssignments.some(p => p.toLowerCase().includes(selProgLower))
      );

      return matchesSearch && matchesCat && matchesDiff && matchesPrem && matchesAudience && matchesProgram;
    });

    return list.sort((a, b) => {
      if (a.isSaving && !b.isSaving) return -1;
      if (!a.isSaving && b.isSaving) return 1;
      let comparison = 0;
      if (sortBy === "name") {
        comparison = a.name.localeCompare(b.name);
      } else if (sortBy === "category") {
        comparison = a.category.localeCompare(b.category);
      } else if (sortBy === "difficulty") {
        comparison = (a.difficulty || "").localeCompare(b.difficulty || "");
      } else if (sortBy === "customMedia") {
        const aHasMedia = a.customMediaUrl ? 1 : 0;
        const bHasMedia = b.customMediaUrl ? 1 : 0;
        comparison = bHasMedia - aHasMedia;
      }
      return sortOrder === "asc" ? comparison : -comparison;
    });
  }, [exercises, deferredSearchQuery, selectedCategory, selectedDifficulty, selectedProgram, premiumFilter, audienceFilter, sortBy, sortOrder]);

  const displayedExercises = useMemo(
    () => filteredExercises.slice(0, visibleCount),
    [filteredExercises, visibleCount]
  );

  // Live duplicate-GIF detection for Create & Edit modals (checks normalized GIF URL & SHA-256 hash against active exercises)
  const newModalMediaUrl = (newMediaInput || newWorkout.customMediaUrl || "").trim();
  const newModalDuplicateGifMatch = useMemo(
    () => findExistingExerciseByGif(exercises, newModalMediaUrl, undefined, pendingNewFile?.sha256),
    [exercises, newModalMediaUrl, pendingNewFile?.sha256]
  );
  const editModalDuplicateGifMatch = useMemo(
    () => (editingExercise ? findExistingExerciseByGif(exercises, editForm.customMediaUrl || "", editingExercise.id, pendingEditFile?.sha256) : null),
    [exercises, editForm.customMediaUrl, editingExercise, pendingEditFile?.sha256]
  );

  // Open Edit Modal
  const handleOpenEdit = (ex: Exercise) => {
    if (pendingEditFile?.previewUrl) URL.revokeObjectURL(pendingEditFile.previewUrl);
    if (pendingEditMaleFile?.previewUrl) URL.revokeObjectURL(pendingEditMaleFile.previewUrl);
    if (pendingEditFemaleFile?.previewUrl) URL.revokeObjectURL(pendingEditFemaleFile.previewUrl);
    setPendingEditFile(null);
    setPendingEditMaleFile(null);
    setPendingEditFemaleFile(null);
    setCloudErrorMsg(null);
    setEditingExercise(ex);
    setEditForm({
      name: ex.name,
      recommendedSets: ex.recommendedSets || "3-4",
      recommendedReps: ex.recommendedReps || "10-12",
      durationMinutes: ex.durationMinutes || 10,
      category: ex.category,
      difficulty: ex.difficulty || "Intermediate",
      muscleGroups: ex.muscleGroups && ex.muscleGroups.length > 0 ? ex.muscleGroups : [ex.category],
      equipment: ex.equipment && ex.equipment.length > 0 ? ex.equipment : ["Dumbbells"],
      locationSuitability: ex.locationSuitability || (ex.equipment?.includes("Bodyweight") ? "Home" : "Gym"),
      goals: ex.goals && ex.goals.length > 0 ? ex.goals : ["Build Muscle"],
      genderSuitability: ex.genderSuitability || (isExplicitlyMarkedWomenWorkout(ex) ? "Women" : "Unisex"),
      womenCategories: ex.womenCategories || (isExplicitlyMarkedWomenWorkout(ex) ? ["Full Body Tone"] : []),
      programAssignments: ex.programAssignments || ["Gym Workout Programs"],
      isPremium: ex.isPremium !== undefined ? ex.isPremium : true,
      customMediaUrl: ex.customMediaUrl || ex.gifUrl || ex.imageUrl || "",
      customMediaType: ex.customMediaType || "image",
      maleGifUrl: ex.maleGifUrl || "",
      femaleGifUrl: ex.femaleGifUrl || "",
      maleMediaType: ex.maleMediaType || "image",
      femaleMediaType: ex.femaleMediaType || "image",
      instructions: ex.instructions && ex.instructions.length > 0 ? ex.instructions : ["Perform movement with strict technique."],
      formInstructions: clampFormInstructionsInput(ex.formInstructions || ""),
      safetyTips: ex.safetyTips && ex.safetyTips.length > 0 ? ex.safetyTips : ["Maintain neutral spine."]
    });
    setEditSuccessMsg("");
  };

  // Save Edit (with optimistic background file upload when new local files are attached)
  const handleSaveEdit = async () => {
    if (!editingExercise) return;
    if (!editForm.name?.trim()) {
      setCloudErrorMsg("Workout name cannot be empty.");
      return;
    }

    const dupGifMatch = findExistingExerciseByGif(
      exercises,
      editForm.customMediaUrl || "",
      editingExercise.id,
      pendingEditFile?.sha256
    );
    if (dupGifMatch) {
      setCloudErrorMsg(formatWorkoutExistsError(dupGifMatch));
      return;
    }

    const updatedForm: Partial<Exercise> = { ...editForm };
    let muscles = Array.isArray(updatedForm.muscleGroups) ? [...updatedForm.muscleGroups] : [];
    const cat = (updatedForm.category || "").trim();
    if (cat === "Biceps" && !muscles.includes("Biceps")) muscles.push("Biceps");
    if (cat === "Triceps" && !muscles.includes("Triceps")) muscles.push("Triceps");
    if (cat === "Chest" && !muscles.includes("Chest")) muscles.push("Chest");
    if (cat === "Back" && !muscles.includes("Back")) muscles.push("Back");
    if (cat === "Legs" && !muscles.includes("Legs")) muscles.push("Legs");
    if (cat === "Shoulders" && !muscles.includes("Shoulders")) muscles.push("Shoulders");
    if (cat === "Core" && !muscles.includes("Core")) muscles.push("Core");
    updatedForm.muscleGroups = muscles;
    updatedForm.categories = Array.from(new Set([cat, ...(updatedForm.categories || [])]));
    updatedForm.formInstructions = sanitizeFormInstructions(updatedForm.formInstructions);

    // Strip blob URLs before saving if no matching pending file exists
    if (updatedForm.maleGifUrl?.startsWith("blob:") && !pendingEditMaleFile) updatedForm.maleGifUrl = editingExercise.maleGifUrl || "";
    if (updatedForm.femaleGifUrl?.startsWith("blob:") && !pendingEditFemaleFile) updatedForm.femaleGifUrl = editingExercise.femaleGifUrl || "";

    // Fast optimistic path when any device file (shared, male, or female) is queued
    if (pendingEditFile || pendingEditMaleFile || pendingEditFemaleFile) {
      const targetSnapshot = { ...editingExercise };
      const fileJob = pendingEditFile ? { ...pendingEditFile } : null;
      const maleJob = pendingEditMaleFile ? { ...pendingEditMaleFile } : null;
      const femaleJob = pendingEditFemaleFile ? { ...pendingEditFemaleFile } : null;
      setEditingExercise(null);
      setPendingEditFile(null);
      setPendingEditMaleFile(null);
      setPendingEditFemaleFile(null);
      setEditSuccessMsg("");
      setCloudErrorMsg(null);

      setOptimisticExercise({
        ...targetSnapshot,
        ...updatedForm,
        ...(fileJob ? {
          customMediaUrl: fileJob.previewUrl,
          gifUrl: fileJob.previewUrl,
          imageUrl: fileJob.previewUrl,
          customMediaType: fileJob.mediaType,
          gifHash: fileJob.sha256 || targetSnapshot.gifHash,
        } : {}),
        ...(maleJob ? { maleGifUrl: maleJob.previewUrl, maleMediaType: maleJob.mediaType } : {}),
        ...(femaleJob ? { femaleGifUrl: femaleJob.previewUrl, femaleMediaType: femaleJob.mediaType } : {}),
        isSaving: true
      } as Exercise);

      void (async () => {
        try {
          const patch: Partial<Exercise> = { ...updatedForm, isSaving: false };
          if (fileJob) {
            const uploadRes = await uploadMediaToCloudWithHash(fileJob.file, targetSnapshot.id, fileJob.mediaType);
            const resolvedHash = uploadRes.sha256 || fileJob.sha256 || "";
            const asyncDup = findExistingExerciseByGif(
              exercises.filter(e => !e.isSaving),
              uploadRes.url,
              targetSnapshot.id,
              resolvedHash
            );
            if (asyncDup) {
              throw new Error(formatWorkoutExistsError(asyncDup));
            }
            patch.customMediaUrl = uploadRes.url;
            patch.gifUrl = uploadRes.url;
            patch.imageUrl = uploadRes.url;
            patch.customMediaType = fileJob.mediaType;
            if (resolvedHash) patch.gifHash = resolvedHash;
          }
          if (maleJob) {
            const maleRes = await uploadMediaToCloudWithHash(maleJob.file, `${targetSnapshot.id}_male`, maleJob.mediaType);
            patch.maleGifUrl = maleRes.url;
            patch.maleMediaType = maleJob.mediaType;
          }
          if (femaleJob) {
            const femaleRes = await uploadMediaToCloudWithHash(femaleJob.file, `${targetSnapshot.id}_female`, femaleJob.mediaType);
            patch.femaleGifUrl = femaleRes.url;
            patch.femaleMediaType = femaleJob.mediaType;
          }
          const ok = await editExercise(targetSnapshot.id, patch);
          if (!ok) {
            throw new Error("Could not confirm changes in Cloud Firestore.");
          }
          if (fileJob?.previewUrl) URL.revokeObjectURL(fileJob.previewUrl);
          if (maleJob?.previewUrl) URL.revokeObjectURL(maleJob.previewUrl);
          if (femaleJob?.previewUrl) URL.revokeObjectURL(femaleJob.previewUrl);
        } catch (err: any) {
          console.error(err);
          if (fileJob?.previewUrl) URL.revokeObjectURL(fileJob.previewUrl);
          if (maleJob?.previewUrl) URL.revokeObjectURL(maleJob.previewUrl);
          if (femaleJob?.previewUrl) URL.revokeObjectURL(femaleJob.previewUrl);
          setOptimisticExercise({ ...targetSnapshot, isSaving: false });
          setCloudErrorMsg(err?.message || "Failed to save edited workout.");
        }
      })();
      return;
    }

    setIsSavingEdit(true);
    try {
      const ok = await editExercise(editingExercise.id, updatedForm);
      if (!ok) {
        setCloudErrorMsg("Could not confirm changes in Cloud Firestore. Please check your connection/permissions.");
        return;
      }
      setCloudErrorMsg(null);
      setEditSuccessMsg("Workout updated successfully!");
      setTimeout(() => {
        setEditingExercise(null);
        setEditSuccessMsg("");
      }, 900);
    } catch (err: any) {
      console.error(err);
      setCloudErrorMsg(err?.message || "Failed to save changes. Please try again.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Quick Inline Edit
  const handleStartQuickEdit = (ex: Exercise) => {
    setQuickEditId(ex.id);
    setQuickName(ex.name);
    setQuickSets(ex.recommendedSets || "3-4");
    setQuickReps(ex.recommendedReps || "10-12");
  };

  const handleSaveQuickEdit = async (exId: string) => {
    setIsSavingQuick(true);
    try {
      const ok = await editExercise(exId, {
        name: quickName.trim(),
        recommendedSets: quickSets.trim(),
        recommendedReps: quickReps.trim()
      });
      if (!ok) {
        setCloudErrorMsg("Quick edit could not be confirmed in Cloud Firestore.");
        return;
      }
      setCloudErrorMsg(null);
      setQuickEditId(null);
    } catch (err: any) {
      console.error(err);
      setCloudErrorMsg(err?.message || "Failed to update workout.");
    } finally {
      setIsSavingQuick(false);
    }
  };

  // Save New Workout — instantaneous optimistic UI with parallel hash/Storage upload
  const handleSaveNewWorkout = async () => {
    setCloudErrorMsg(null);
    const rawName = (newWorkout.name || "").trim();
    if (!rawName) {
      setCloudErrorMsg("Please provide a workout name.");
      return;
    }

    const rawMediaUrl = (newMediaInput.trim() || newWorkout.customMediaUrl || "").trim();
    const isBlobPreview = rawMediaUrl.toLowerCase().startsWith("blob:");
    const nonBlobUrl = isBlobPreview ? "" : rawMediaUrl;

    // 1. Synchronous duplicate check against active library items by real URL or SHA-256 hash
    const duplicateGifEx = findExistingExerciseByGif(
      exercises,
      nonBlobUrl,
      undefined,
      pendingNewFile?.sha256
    );
    if (duplicateGifEx) {
      setCloudErrorMsg(formatWorkoutExistsError(duplicateGifEx));
      return;
    }

    const fileJob = pendingNewFile ? { ...pendingNewFile } : null;
    const maleJob = pendingNewMaleFile ? { ...pendingNewMaleFile } : null;
    const femaleJob = pendingNewFemaleFile ? { ...pendingNewFemaleFile } : null;
    const newId = `custom_ex_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nonBlobMaleUrl = newWorkout.maleGifUrl?.startsWith("blob:") ? "" : (newWorkout.maleGifUrl || "").trim();
    const nonBlobFemaleUrl = newWorkout.femaleGifUrl?.startsWith("blob:") ? "" : (newWorkout.femaleGifUrl || "").trim();
    const snapshotWorkout: Partial<Exercise> = {
      ...newWorkout,
      name: rawName,
      maleGifUrl: nonBlobMaleUrl,
      femaleGifUrl: nonBlobFemaleUrl,
      formInstructions: sanitizeFormInstructions(newWorkout.formInstructions)
    };
    const lowerMedia = (fileJob ? fileJob.mediaType : nonBlobUrl).toLowerCase();
    const isVideo = fileJob ? fileJob.mediaType === "video" : (lowerMedia.endsWith(".mp4") || lowerMedia.endsWith(".webm"));
    const previewDisplayUrl = fileJob?.previewUrl || nonBlobUrl || maleJob?.previewUrl || nonBlobMaleUrl || femaleJob?.previewUrl || nonBlobFemaleUrl;

    // 2. Close modal immediately & insert optimistic Saving item into state
    handleCloseAddModal(Boolean(fileJob || maleJob || femaleJob));

    const optimisticItem: Exercise = {
      id: newId,
      name: rawName,
      muscleGroups: snapshotWorkout.muscleGroups?.length ? snapshotWorkout.muscleGroups : [snapshotWorkout.category || "Gym Workouts"],
      difficulty: snapshotWorkout.difficulty || "Intermediate",
      instructions: snapshotWorkout.instructions?.length ? snapshotWorkout.instructions : ["Execute controlled movement through full range of motion."],
      formInstructions: snapshotWorkout.formInstructions || "",
      equipment: snapshotWorkout.equipment?.length ? snapshotWorkout.equipment : ["Dumbbells"],
      category: snapshotWorkout.category || "Gym Workouts",
      categories: snapshotWorkout.categories?.length ? snapshotWorkout.categories : [snapshotWorkout.category || "Gym Workouts"],
      isPremium: snapshotWorkout.isPremium !== undefined ? snapshotWorkout.isPremium : true,
      gifUrl: previewDisplayUrl,
      imageUrl: previewDisplayUrl,
      customMediaUrl: previewDisplayUrl,
      customMediaType: isVideo ? "video" : "image",
      maleGifUrl: maleJob?.previewUrl || nonBlobMaleUrl,
      femaleGifUrl: femaleJob?.previewUrl || nonBlobFemaleUrl,
      maleMediaType: maleJob?.mediaType || snapshotWorkout.maleMediaType || "image",
      femaleMediaType: femaleJob?.mediaType || snapshotWorkout.femaleMediaType || "image",
      recommendedSets: snapshotWorkout.recommendedSets || "3-4",
      recommendedReps: snapshotWorkout.recommendedReps || "10-12",
      durationMinutes: snapshotWorkout.durationMinutes || 10,
      locationSuitability: snapshotWorkout.locationSuitability,
      goals: snapshotWorkout.goals,
      womenCategories: snapshotWorkout.womenCategories,
      programAssignments: snapshotWorkout.programAssignments,
      genderSuitability: snapshotWorkout.genderSuitability,
      gifHash: fileJob?.sha256,
      isCustom: true,
      isSaving: true
    };
    setOptimisticExercise(optimisticItem);

    // 3. Background upload (if files selected) + single Firestore write; swap blob URL silently & revoke
    void (async () => {
      try {
        let finalMediaUrl = nonBlobUrl;
        let finalHash = fileJob?.sha256 || "";
        let finalMaleUrl = nonBlobMaleUrl;
        let finalFemaleUrl = nonBlobFemaleUrl;

        if (fileJob) {
          const uploadRes = await uploadMediaToCloudWithHash(fileJob.file, newId, fileJob.mediaType);
          finalMediaUrl = uploadRes.url;
          finalHash = uploadRes.sha256 || finalHash;
        }
        if (maleJob) {
          const maleRes = await uploadMediaToCloudWithHash(maleJob.file, `${newId}_male`, maleJob.mediaType);
          finalMaleUrl = maleRes.url;
        }
        if (femaleJob) {
          const femaleRes = await uploadMediaToCloudWithHash(femaleJob.file, `${newId}_female`, femaleJob.mediaType);
          finalFemaleUrl = femaleRes.url;
        }
        if (!finalMediaUrl) {
          finalMediaUrl = finalMaleUrl || finalFemaleUrl || "";
        }

        const asyncDup = findExistingExerciseByGif(
          exercises.filter(e => !e.isSaving),
          finalMediaUrl,
          newId,
          finalHash
        );
        if (asyncDup && finalMediaUrl !== finalMaleUrl && finalMediaUrl !== finalFemaleUrl) {
          throw new Error(formatWorkoutExistsError(asyncDup));
        }

        await addWorkout({
          ...snapshotWorkout,
          id: newId,
          customMediaUrl: finalMediaUrl,
          customMediaType: isVideo ? "video" : "image",
          gifUrl: finalMediaUrl,
          imageUrl: finalMediaUrl,
          ...(finalMaleUrl ? { maleGifUrl: finalMaleUrl, maleMediaType: maleJob?.mediaType || snapshotWorkout.maleMediaType || "image" } : {}),
          ...(finalFemaleUrl ? { femaleGifUrl: finalFemaleUrl, femaleMediaType: femaleJob?.mediaType || snapshotWorkout.femaleMediaType || "image" } : {}),
          ...(finalHash ? { gifHash: finalHash } : {}),
          isSaving: false
        });

        if (fileJob?.previewUrl) URL.revokeObjectURL(fileJob.previewUrl);
        if (maleJob?.previewUrl) URL.revokeObjectURL(maleJob.previewUrl);
        if (femaleJob?.previewUrl) URL.revokeObjectURL(femaleJob.previewUrl);
      } catch (err: any) {
        console.error(err);
        removeOptimisticExercise(newId);
        if (fileJob?.previewUrl) URL.revokeObjectURL(fileJob.previewUrl);
        if (maleJob?.previewUrl) URL.revokeObjectURL(maleJob.previewUrl);
        if (femaleJob?.previewUrl) URL.revokeObjectURL(femaleJob.previewUrl);
        setCloudErrorMsg(err?.message || "Failed to create workout.");
      }
    })();
  };

  // Handle File selection inside modals: instant local preview + fast SHA-256 duplicate check (no blocking upload in modal)
  const handleModalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isNew: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 25 * 1024 * 1024) {
      setCloudErrorMsg("Uploaded media file exceeds 25MB limit.");
      return;
    }

    const isVideo = file.type.startsWith("video/");
    const mediaType: "image" | "video" = isVideo ? "video" : "image";
    const previewUrl = URL.createObjectURL(file);

    try {
      const sha256 = await AssetManifestService.computeBlobSha256(file);
      const dupGifMatch = findExistingExerciseByGif(
        exercises,
        "",
        isNew ? undefined : editingExercise?.id,
        sha256
      );
      if (dupGifMatch) {
        URL.revokeObjectURL(previewUrl);
        setCloudErrorMsg(formatWorkoutExistsError(dupGifMatch));
        return;
      }

      const selection: PendingMediaSelection = { file, previewUrl, sha256, mediaType };
      if (isNew) {
        if (pendingNewFile?.previewUrl) URL.revokeObjectURL(pendingNewFile.previewUrl);
        setPendingNewFile(selection);
        setNewWorkout(prev => ({ ...prev, customMediaUrl: previewUrl, customMediaType: mediaType }));
        setNewMediaInput(previewUrl);
      } else {
        if (pendingEditFile?.previewUrl) URL.revokeObjectURL(pendingEditFile.previewUrl);
        setPendingEditFile(selection);
        setEditForm(prev => ({ ...prev, customMediaUrl: previewUrl, customMediaType: mediaType }));
      }
      setCloudErrorMsg(null);
    } catch (err: any) {
      URL.revokeObjectURL(previewUrl);
      console.error("File preview error:", err);
      setCloudErrorMsg(err?.message || "Failed to prepare file preview.");
    }
  };

  // Handle gender-specific (Male / Female) GIF or video upload inside Add / Edit modals
  const handleGenderMediaUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    gender: "male" | "female",
    isNew: boolean
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 25 * 1024 * 1024) {
      setCloudErrorMsg("Uploaded media file exceeds 25MB limit.");
      return;
    }
    const mediaType: "image" | "video" = file.type.startsWith("video/") ? "video" : "image";
    const previewUrl = URL.createObjectURL(file);
    try {
      const sha256 = await AssetManifestService.computeBlobSha256(file);
      const selection: PendingMediaSelection = { file, previewUrl, sha256, mediaType };
      if (isNew) {
        if (gender === "male") {
          if (pendingNewMaleFile?.previewUrl) URL.revokeObjectURL(pendingNewMaleFile.previewUrl);
          setPendingNewMaleFile(selection);
          setNewWorkout(prev => ({ ...prev, maleGifUrl: previewUrl, maleMediaType: mediaType }));
        } else {
          if (pendingNewFemaleFile?.previewUrl) URL.revokeObjectURL(pendingNewFemaleFile.previewUrl);
          setPendingNewFemaleFile(selection);
          setNewWorkout(prev => ({ ...prev, femaleGifUrl: previewUrl, femaleMediaType: mediaType }));
        }
      } else {
        if (gender === "male") {
          if (pendingEditMaleFile?.previewUrl) URL.revokeObjectURL(pendingEditMaleFile.previewUrl);
          setPendingEditMaleFile(selection);
          setEditForm(prev => ({ ...prev, maleGifUrl: previewUrl, maleMediaType: mediaType }));
        } else {
          if (pendingEditFemaleFile?.previewUrl) URL.revokeObjectURL(pendingEditFemaleFile.previewUrl);
          setPendingEditFemaleFile(selection);
          setEditForm(prev => ({ ...prev, femaleGifUrl: previewUrl, femaleMediaType: mediaType }));
        }
      }
      setCloudErrorMsg(null);
    } catch (err: any) {
      URL.revokeObjectURL(previewUrl);
      setCloudErrorMsg(err?.message || "Failed to prepare gender media preview.");
    }
  };

  return (
    <div id="admin_workout_editor_root" className="space-y-6 text-[#171717] dark:text-neutral-100">
      
      {/* Command Control Header - AlexFitnessHub Command Desk */}
      <div className="bg-white dark:bg-[#121216] rounded-3xl p-5 sm:p-7 border border-[#E5E5E5] dark:border-neutral-800 space-y-5 shadow-xs">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400 text-[10px] font-mono font-black uppercase px-2.5 py-1 rounded-full border border-red-200 dark:border-[#E53935]/40">
                <Dumbbell className="w-3 h-3 text-[#E53935]" />
                Workout Management Desk
              </span>
              <span className="text-xs font-mono font-bold tabular-nums text-[#525252] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] px-2.5 py-1 rounded-full border border-[#E5E5E5] dark:border-neutral-800">
                {filteredExercises.length} of {exercises.length} Exercises Loaded
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight font-sans">
              Exercise Catalog & Prescription Desk
            </h2>
            <p className="text-xs text-[#525252] dark:text-neutral-400 max-w-2xl font-medium leading-relaxed">
              Configure authoritative workout targets, progressive overload prescriptions (sets × reps), difficulty ratings, and visual GIF demonstration media.
            </p>
          </div>

          {/* Primary High-Priority CTA: Add New Exercise */}
          <div className="w-full lg:w-auto shrink-0 flex items-center gap-3">
            <button
              type="button"
              id="admin-add-exercise-btn"
              onClick={handleOpenAddModal}
              className="w-full lg:w-auto min-h-[44px] bg-[#E53935] hover:bg-[#C62828] active:scale-95 text-white font-sans font-black uppercase tracking-wider text-xs px-6 py-3.5 rounded-2xl transition-all shadow-lg shadow-[#E53935]/20 flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add New Exercise</span>
            </button>
          </div>
        </div>

        {/* Secondary Audit, Cleaner & Optimization Action Bar */}
        <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[#525252] dark:text-neutral-400 text-[11px] font-mono uppercase font-bold">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-[#D4AF37]" />
            <span>Database Maintenance & Integrity Tools:</span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap w-full md:w-auto">
            <button
              type="button"
              onClick={() => handleRunHomeAuditPurge(false)}
              disabled={isPurgingHome || isResettingPrograms}
              className="w-full sm:w-auto min-h-[40px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[#171717] dark:text-white border border-[#D4D4D4] dark:border-neutral-700 font-sans font-black uppercase tracking-wider text-xs px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50"
              title="Scan and delete any workouts categorized as 'home' that contain restricted equipment tags (barbell, dumbbell, machines)"
            >
              {isPurgingHome ? (
                <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{isPurgingHome ? "Auditing Home..." : "Purge Restricted Home Workouts"}</span>
            </button>

            <button
              type="button"
              onClick={handleRemoveFemaleFromAll}
              disabled={isUpdatingAudience || isPurgingHome || isResettingPrograms}
              className="w-full sm:w-auto min-h-[40px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[#171717] dark:text-white border border-[#D4D4D4] dark:border-neutral-700 font-sans font-black uppercase tracking-wider text-xs px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50"
              title="Set all workouts to Unisex and remove female-only tags allowing admin to manage all workouts universally"
            >
              {isUpdatingAudience ? (
                <RefreshCw className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 animate-spin" />
              ) : (
                <Users className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              )}
              <span>{isUpdatingAudience ? "Removing Female Tags..." : "Remove Female Tag From All"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleResetAndCleanAllPrograms(false)}
              disabled={isResettingPrograms || isPurgingHome}
              className="w-full sm:w-auto min-h-[40px] bg-amber-600 hover:bg-amber-500 text-white font-sans font-black uppercase tracking-wider text-xs px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50"
              title="One-Click Auto Clean: on back & biceps day removes chest or leg drills; limits daily workouts to 10 max"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResettingPrograms ? "animate-spin" : ""}`} />
              <span>{isResettingPrograms ? "Resetting All Programs..." : "Reset & Clean All Programs"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsArchiveModalOpen(true);
                loadArchivedExercises();
              }}
              className="w-full sm:w-auto min-h-[40px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 border border-[#D4D4D4] dark:border-neutral-700 font-sans font-black uppercase tracking-wider text-xs px-4 py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
              title="View soft-deleted archived exercises and restore them back to the catalog"
            >
              <Trash2 className="w-3.5 h-3.5 text-[#525252] dark:text-neutral-400" />
              <span>Archived / Deleted</span>
            </button>
          </div>
        </div>

        {/* Inline Confirmation Prompt for Maintenance Actions */}
        {pendingMaintenanceAction && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fade-in">
            <div className="space-y-1">
              <p className="font-black uppercase tracking-wide flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                {pendingMaintenanceAction === "purge_home"
                  ? "Confirm Home Workout Equipment Integrity Audit"
                  : "Confirm One-Click Reset & Auto-Clean All Program Days"}
              </p>
              <p className="text-[11px] text-amber-800/90 dark:text-amber-200/80 leading-relaxed">
                {pendingMaintenanceAction === "purge_home"
                  ? "Scans workouts categorized as 'home' and deletes any containing restricted equipment tags (barbell, dumbbell)."
                  : "Scans every program split day to remove mismatched body-part drills and enforce a strict 10-drill daily cap."}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  pendingMaintenanceAction === "purge_home"
                    ? handleRunHomeAuditPurge(true)
                    : handleResetAndCleanAllPrograms(true)
                }
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black uppercase tracking-wider text-[11px] cursor-pointer"
              >
                Confirm & Run
              </button>
              <button
                type="button"
                onClick={() => setPendingMaintenanceAction(null)}
                className="min-h-[38px] px-3 py-2 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 font-bold text-[11px] hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Cloud Persistence Error Banner */}
      {cloudErrorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/70 border border-red-200 dark:border-[#E53935]/50 text-red-800 dark:text-red-200 text-xs font-bold flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0" />
            <span>{cloudErrorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setCloudErrorMsg(null)}
            className="text-red-700 dark:text-red-300 hover:text-red-900 dark:hover:text-white text-xs px-2.5 py-1 rounded bg-red-100 dark:bg-red-900/40 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Audience Notice Banner */}
      {audienceNotice && (
        <div className="p-4 rounded-2xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-500/40 text-cyan-800 dark:text-cyan-200 text-xs font-bold flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <span>{audienceNotice}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setAudienceNotice(null)} 
            className="text-cyan-700 dark:text-cyan-300 hover:text-cyan-900 dark:hover:text-white text-xs px-2.5 py-1 rounded bg-cyan-100 dark:bg-cyan-900/40 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-Desk Navigation Switcher */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E5E5E5] dark:border-neutral-800 pb-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAdminWorkoutSubTab("catalog")}
            className={`min-h-[42px] px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer border ${
              adminWorkoutSubTab === "catalog"
                ? "bg-[#E53935] text-white border-[#E53935]"
                : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
            }`}
          >
            <Dumbbell className={`w-4 h-4 ${adminWorkoutSubTab === "catalog" ? "text-white" : "text-[#E53935]"}`} />
            <span>Exercise Catalog & Prescriptions</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold tabular-nums ${
              adminWorkoutSubTab === "catalog" ? "bg-black/30 text-white" : "bg-[#E53935] text-white"
            }`}>
              {exercises.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAdminWorkoutSubTab("schedules")}
            className={`min-h-[42px] px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer border ${
              adminWorkoutSubTab === "schedules"
                ? "bg-[#E53935] text-white border-[#E53935]"
                : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
            }`}
          >
            <Repeat className={`w-4 h-4 ${adminWorkoutSubTab === "schedules" ? "text-white" : "text-amber-600 dark:text-[#F4D06F]"}`} />
            <span>Program Schedules & Vertical Split Architect</span>
            <span className="text-[10px] bg-amber-100 dark:bg-[#D4AF37]/20 text-amber-800 dark:text-[#F4D06F] border border-amber-300 dark:border-[#D4AF37]/40 px-2 py-0.5 rounded-full font-mono font-bold">
              All Programs
            </span>
          </button>
        </div>

        {/* Quick Add Exercise Trigger on Desktop & Mobile */}
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="min-h-[40px] px-4 py-2 bg-white dark:bg-[#18181D] hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 text-amber-700 dark:text-[#F4D06F] border border-amber-300 dark:border-[#D4AF37]/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
          title="Add a new custom exercise"
        >
          <Plus className="w-3.5 h-3.5 text-[#E53935] stroke-[2.5]" />
          <span>+ Add Exercise</span>
        </button>
      </div>

      {/* VIEW: PROGRAM SCHEDULES & VERTICAL SPLIT ARCHITECT */}
      {adminWorkoutSubTab === "schedules" && (
        <div className="animate-fade-in">
          <AdminWorkoutChallengeEngine />
        </div>
      )}

      {/* VIEW: EXERCISE CATALOG & PRESCRIPTION CONTROLS */}
      {adminWorkoutSubTab === "catalog" && (
        <>
          {/* Filter and View Layout Controls */}
          <div className="bg-white dark:bg-[#121216] rounded-3xl p-5 border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          
          {/* Search Box */}
          <div className="relative sm:col-span-2 lg:col-span-3">
            <Search className="w-4 h-4 text-[#737373] dark:text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by exercise name, target muscle, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl pl-9 pr-3 py-2.5 text-xs font-bold text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] transition-all"
            />
          </div>

          {/* Program Assignment Filter */}
          <div className="lg:col-span-2">
            <select
              value={selectedProgram}
              onChange={(e) => setSelectedProgram(e.target.value)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-3 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
            >
              <option value="All" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Program: All Programs</option>
              {availableProgramOptions.map(p => (
                <option key={p} value={p} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Program: {p}</option>
              ))}
            </select>
          </div>

          {/* Category Filter */}
          <div className="lg:col-span-2">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-3 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
            >
              {CATEGORIES.map(cat => (
                <option key={cat} value={cat} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Category: {cat}</option>
              ))}
            </select>
          </div>

          {/* Audience / Gender Filter */}
          <div className="lg:col-span-2">
            <select
              value={audienceFilter}
              onChange={(e) => setAudienceFilter(e.target.value as any)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-3 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
            >
              <option value="All" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Audience: All ({exercises.length})</option>
              <option value="Unisex" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Audience: 👥 Unisex ({catalogCounts.unisex})</option>
              <option value="Men" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Audience: ⚡ Men ({catalogCounts.men})</option>
              <option value="Women" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Audience: 🌸 Women ({catalogCounts.women})</option>
            </select>
          </div>

          {/* Difficulty Filter */}
          <div className="lg:col-span-1">
            <select
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-2 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
            >
              {DIFFICULTIES.map(diff => (
                <option key={diff} value={diff} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">{diff}</option>
              ))}
            </select>
          </div>

          {/* Tier Filter */}
          <div className="lg:col-span-2">
            <select
              value={premiumFilter}
              onChange={(e) => setPremiumFilter(e.target.value as any)}
              className="w-full min-h-[42px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-3 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
            >
              <option value="All" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Tier: All</option>
              <option value="Premium" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Tier: Premium ({catalogCounts.premium})</option>
              <option value="Free" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Tier: Free ({catalogCounts.free})</option>
            </select>
          </div>

        </div>

        {/* View Switcher & Result Stats Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 text-xs">
          <div className="flex items-center gap-3">
            <span className="text-[#525252] dark:text-neutral-400 font-medium tabular-nums">
              Showing <strong className="text-[#171717] dark:text-white font-bold">{displayedExercises.length}</strong> of <strong className="text-[#171717] dark:text-white font-bold">{filteredExercises.length}</strong> matched ({exercises.length} total)
            </span>
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")} 
                className="text-[#E53935] hover:underline font-bold cursor-pointer"
              >
                Reset filter
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap self-end sm:self-auto">
            {/* Sort Dropdown */}
            <div className="flex items-center gap-1.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#525252] dark:text-neutral-300">
              <span className="text-[10px] font-mono uppercase text-[#737373] dark:text-neutral-500">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-transparent border-none text-xs font-bold text-[#171717] dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="name" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Name (A-Z)</option>
                <option value="category" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Category</option>
                <option value="difficulty" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Difficulty</option>
                <option value="customMedia" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Custom Media First</option>
              </select>
              <button
                onClick={() => setSortOrder(prev => prev === "asc" ? "desc" : "asc")}
                className="p-1 text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                title={`Toggle sort order (Currently ${sortOrder.toUpperCase()})`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Layout Mode Toggle */}
            <div className="flex bg-[#F7F7F7] dark:bg-[#18181D] p-1 rounded-xl border border-[#D4D4D4] dark:border-neutral-800">
              <button
                onClick={() => setViewMode("table")}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === "table"
                    ? "bg-[#E53935] text-white"
                    : "text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
                title="Table Layout"
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Table</span>
              </button>

              <button
                onClick={() => setViewMode("grid")}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-[#E53935] text-white"
                    : "text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
                title="Grid Layout"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </button>
            </div>

            {/* Quick Add Exercise Action */}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="min-h-[38px] bg-[#E53935] hover:bg-[#C62828] active:scale-95 text-white text-xs font-black uppercase tracking-wider px-3.5 py-1.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
              title="Add New Exercise to Catalog"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Add Exercise</span>
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================================
          TABLE VIEW: AlexFitnessHub Data Desk
          ========================================================================= */}
      {viewMode === "table" && (
        <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-xs">
          <div className="sm:hidden px-4 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-[#525252] dark:text-neutral-400 flex items-center justify-between">
            <span>← Scroll horizontally to see full workout row</span>
            <span>Edit / Delete at far right →</span>
          </div>
          <div className="overflow-x-auto overflow-y-auto max-h-[750px] scrollbar-thin">
            <table className="w-full min-w-[780px] text-left border-collapse text-xs">
              <thead className="bg-[#F7F7F7] dark:bg-[#18181D] text-[10px] uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400 border-b border-[#E5E5E5] dark:border-neutral-800 sticky top-0 z-10">
                <tr>
                  <th className="py-3.5 px-4 font-bold">#</th>
                  <th className="py-3.5 px-4 font-bold">Exercise & Media</th>
                  <th className="py-3.5 px-4 font-bold">Audience</th>
                  <th className="py-3.5 px-4 font-bold">Category & Muscle</th>
                  <th className="py-3.5 px-4 font-bold">Prescription (Sets × Reps)</th>
                  <th className="py-3.5 px-4 font-bold">Difficulty & Tier</th>
                  <th className="py-3.5 px-4 font-bold">Media Status</th>
                  <th className="py-3.5 px-4 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                {filteredExercises.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-[#525252] dark:text-neutral-400 space-y-2">
                      <Dumbbell className="w-8 h-8 text-[#737373] dark:text-neutral-600 mx-auto mb-2" />
                      <p className="font-bold text-[#171717] dark:text-white text-sm">No exercises matched your query.</p>
                      <p className="text-xs text-[#737373] dark:text-neutral-500 mt-1">Try clearing filters, search keywords, or add a new exercise directly.</p>
                      <button
                        type="button"
                        onClick={handleOpenAddModal}
                        className="mt-3 min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Add New Exercise</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  displayedExercises.map((exercise, index) => {
                    const isQuickEditing = quickEditId === exercise.id;

                    return (
                      <tr 
                        key={exercise.id} 
                        className={`hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]/70 transition-colors ${
                          isQuickEditing ? "bg-red-50/70 dark:bg-red-950/20" : ""
                        }`}
                      >
                        {/* Index */}
                        <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-[#737373] dark:text-neutral-500">
                          {index + 1}
                        </td>

                        {/* Exercise & Thumbnail */}
                        <td className="py-3 px-4 min-w-[240px]">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#111] shrink-0 border border-[#D4D4D4] dark:border-neutral-800 relative group">
                              <UnifiedExerciseMedia
                                exerciseId={exercise.id}
                                exerciseName={exercise.name}
                                mediaUrl={exercise.customMediaUrl || exercise.gifUrl || exercise.imageUrl}
                                fitContainer={true}
                                priority={index < 6}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            
                            <div className="min-w-0">
                              {isQuickEditing ? (
                                <input
                                  type="text"
                                  value={quickName}
                                  onChange={(e) => setQuickName(e.target.value)}
                                  className="w-full bg-white dark:bg-[#18181D] border border-[#E53935] rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none"
                                />
                              ) : (
                                <>
                                  <h4 className="font-extrabold text-xs sm:text-sm text-[#171717] dark:text-white truncate leading-snug">
                                    {exercise.name}
                                  </h4>
                                  <span className="text-[10px] font-mono text-[#737373] dark:text-neutral-500 truncate block">
                                    ID: {exercise.id}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Audience / Target Designation */}
                        <td className="py-3 px-4 min-w-[130px]">
                          <select
                            value={exercise.genderSuitability || "Unisex"}
                            onChange={(e) => handleSetAudience(exercise, e.target.value as any)}
                            className={`px-2.5 py-1 rounded-full border text-[10px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                              exercise.genderSuitability === "Women"
                                ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
                                : exercise.genderSuitability === "Men"
                                ? "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30"
                                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                            }`}
                            title="Set workout target audience"
                          >
                            <option value="Unisex" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">👥 Unisex</option>
                            <option value="Men" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">⚡ Men</option>
                            <option value="Women" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">🌸 Women</option>
                          </select>
                          {exercise.genderSuitability === "Women" && (
                            <button
                              type="button"
                              onClick={() => handleSetAudience(exercise, "Unisex")}
                              className="text-[9px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-900 dark:hover:text-cyan-300 underline block mt-1 font-medium cursor-pointer"
                              title="Make this workout unisex"
                            >
                              Remove Female
                            </button>
                          )}
                        </td>

                        {/* Category & Muscle & Program Assignments */}
                        <td className="py-3 px-4 min-w-[160px]">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 font-bold text-[10px]">
                            {exercise.category}
                          </span>
                          <div className="text-[10px] text-[#525252] dark:text-neutral-400 font-medium truncate mt-0.5">
                            {exercise.muscleGroups?.slice(0, 2).join(", ") || exercise.bodyPart || "Core"}
                          </div>
                          {exercise.programAssignments && exercise.programAssignments.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {exercise.programAssignments.slice(0, 2).map((prog, pIdx) => (
                                <span key={pIdx} className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-[#E53935]/30 truncate max-w-[140px]" title={prog}>
                                  {prog}
                                </span>
                              ))}
                              {exercise.programAssignments.length > 2 && (
                                <span className="text-[9px] font-mono text-[#737373] dark:text-neutral-500">+{exercise.programAssignments.length - 2}</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Prescription (Sets × Reps) */}
                        <td className="py-3 px-4 min-w-[180px]">
                          {isQuickEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={quickSets}
                                onChange={(e) => setQuickSets(e.target.value)}
                                placeholder="Sets"
                                className="w-16 bg-white dark:bg-[#18181D] border border-[#E53935] rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none"
                              />
                              <span className="text-[#737373] dark:text-neutral-500">×</span>
                              <input
                                type="text"
                                value={quickReps}
                                onChange={(e) => setQuickReps(e.target.value)}
                                placeholder="Reps"
                                className="w-20 bg-white dark:bg-[#18181D] border border-[#E53935] rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-1 rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white font-black text-[11px] font-mono tabular-nums">
                                {exercise.recommendedSets || "3-4"} Sets
                              </span>
                              <span className="text-[#737373] dark:text-neutral-500 font-mono text-xs">×</span>
                              <span className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-[#E53935]/30 text-red-700 dark:text-red-300 font-black text-[11px] font-mono tabular-nums">
                                {exercise.recommendedReps || "10-12"} Reps
                              </span>
                            </div>
                          )}
                        </td>

                        {/* Difficulty & Tier */}
                        <td className="py-3 px-4 min-w-[140px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#525252] dark:text-neutral-300 text-[10px] font-mono font-bold">
                              {exercise.difficulty || "Intermediate"}
                            </span>
                            {exercise.isPremium ? (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-[#D4AF37]/40 text-amber-800 dark:text-[#F4D06F] text-[10px] font-black uppercase">
                                <Sparkles className="w-2.5 h-2.5" /> Premium
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase">
                                Free
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Media Status */}
                        <td className="py-3 px-4 min-w-[120px]">
                          {exercise.isSaving ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-500/30">
                              <RefreshCw className="w-3 h-3 animate-spin" /> Saving...
                            </span>
                          ) : exercise.customMediaUrl ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Custom
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-[#525252] dark:text-neutral-400 bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded-md border border-[#E5E5E5] dark:border-neutral-800">
                              Standard
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right whitespace-nowrap min-w-[150px]">
                          {isQuickEditing ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleSaveQuickEdit(exercise.id)}
                                disabled={isSavingQuick}
                                className="min-h-[34px] px-2.5 py-1.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer transition"
                              >
                                <Save className="w-3 h-3" /> Save
                              </button>
                              <button
                                onClick={() => setQuickEditId(null)}
                                className="min-h-[34px] px-2.5 py-1.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-300 border border-[#D4D4D4] dark:border-neutral-700 rounded-lg font-bold text-[11px] cursor-pointer transition"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleStartQuickEdit(exercise)}
                                className="min-h-[34px] min-w-[34px] p-1.5 text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] rounded-lg transition cursor-pointer flex items-center justify-center"
                                title="Quick Edit Sets & Reps"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleOpenEdit(exercise)}
                                className="min-h-[34px] px-2.5 py-1.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white text-[11px] font-bold rounded-xl transition cursor-pointer"
                                title="Full Workout Configuration"
                              >
                                Edit All
                              </button>
                              <button
                                onClick={() => {
                                  setDeleteModalTarget({
                                    id: exercise.id,
                                    name: exercise.name,
                                    category: exercise.category,
                                    muscleGroup: exercise.muscleGroups,
                                    equipment: exercise.equipment,
                                    sets: exercise.recommendedSets,
                                    reps: exercise.recommendedReps
                                  });
                                }}
                                className="min-h-[34px] min-w-[34px] p-1.5 text-[#737373] dark:text-neutral-500 hover:text-[#E53935] hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition cursor-pointer flex items-center justify-center"
                                title="Delete Exercise"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {filteredExercises.length > visibleCount && (
            <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#525252] dark:text-neutral-400 tabular-nums">
                Showing {displayedExercises.length} of {filteredExercises.length} workouts
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 30)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider cursor-pointer transition"
              >
                Load More Workouts ({filteredExercises.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          GRID VIEW: Responsive Card Grid Layout
          ========================================================================= */}
      {viewMode === "grid" && (
        <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {displayedExercises.map((exercise, index) => {
            const isQuickEditing = quickEditId === exercise.id;

            return (
              <div
                key={exercise.id}
                className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden hover:border-[#D4D4D4] dark:hover:border-neutral-700 transition-all flex flex-col justify-between shadow-xs"
              >
                {/* Media Header */}
                <div>
                  <div className="relative h-44 bg-[#111] overflow-hidden group">
                    <UnifiedExerciseMedia
                      exerciseId={exercise.id}
                      exerciseName={exercise.name}
                      mediaUrl={exercise.customMediaUrl || exercise.gifUrl || exercise.imageUrl}
                      fitContainer={true}
                      priority={index < 6}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2.5 left-2.5 flex gap-1.5 flex-wrap">
                      <span className="bg-black/80 backdrop-blur-xs text-white border border-[var(--border)] dark:border-neutral-700 font-mono text-[9px] font-black uppercase px-2 py-0.5 rounded-md">
                        {exercise.category}
                      </span>
                      {exercise.isSaving && (
                        <span className="bg-amber-500 text-black font-black text-[9px] uppercase px-2 py-0.5 rounded-md flex items-center gap-1">
                          <RefreshCw className="w-2.5 h-2.5 animate-spin" /> Saving...
                        </span>
                      )}
                      {exercise.isPremium ? (
                        <span className="bg-[#D4AF37] text-black font-black text-[9px] uppercase px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" /> Premium
                        </span>
                      ) : (
                        <span className="bg-emerald-600 text-white font-bold text-[9px] uppercase px-2 py-0.5 rounded-md">
                          Free
                        </span>
                      )}
                    </div>
                    <div className="absolute top-2.5 right-2.5 bg-black/80 border border-[var(--border)] dark:border-neutral-700 text-neutral-200 text-[9px] font-mono font-bold px-2 py-0.5 rounded-md">
                      {exercise.difficulty || "Intermediate"}
                    </div>
                  </div>

                  {/* Body Details */}
                  <div className="p-4 space-y-3">
                    {isQuickEditing ? (
                      <div className="space-y-2 bg-[#F7F7F7] dark:bg-[#18181D] p-3 rounded-2xl border border-[#E53935]/40">
                        <div>
                          <label className="block text-[9px] font-black uppercase text-[#525252] dark:text-neutral-400">Exercise Name</label>
                          <input
                            type="text"
                            value={quickName}
                            onChange={(e) => setQuickName(e.target.value)}
                            className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[9px] font-black uppercase text-[#525252] dark:text-neutral-400">Sets</label>
                            <input
                              type="text"
                              value={quickSets}
                              onChange={(e) => setQuickSets(e.target.value)}
                              placeholder="e.g. 3-4"
                              className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[9px] font-black uppercase text-[#525252] dark:text-neutral-400">Reps</label>
                            <input
                              type="text"
                              value={quickReps}
                              onChange={(e) => setQuickReps(e.target.value)}
                              placeholder="e.g. 10-12"
                              className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2 py-1 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => handleSaveQuickEdit(exercise.id)}
                            disabled={isSavingQuick}
                            className="flex-1 bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-[11px] py-1.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" /> Save
                          </button>
                          <button
                            onClick={() => setQuickEditId(null)}
                            className="px-3 bg-white dark:bg-[#121216] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-300 font-bold text-[11px] py-1.5 rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <h3 className="font-black text-sm text-[#171717] dark:text-white leading-snug line-clamp-1">
                          {exercise.name}
                        </h3>

                        {/* Prescriptions Tiles */}
                        <div className="mt-2.5 grid grid-cols-2 gap-2 text-center">
                          <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                            <span className="block text-[8px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-500">Target Sets</span>
                            <span className="block text-xs font-black text-[#171717] dark:text-white tabular-nums">{exercise.recommendedSets || "3-4"} Sets</span>
                          </div>
                          <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                            <span className="block text-[8px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-500">Target Reps</span>
                            <span className="block text-xs font-black text-[#E53935] tabular-nums">{exercise.recommendedReps || "10-12"} Reps</span>
                          </div>
                        </div>

                        {/* Target Muscles & Audience Tag */}
                        <div className="mt-2.5 flex items-center justify-between gap-1 flex-wrap">
                          <div className="flex flex-wrap gap-1">
                            {exercise.muscleGroups?.slice(0, 2).map((m, i) => (
                              <span key={i} className="text-[9px] font-bold text-[#525252] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 px-2 py-0.5 rounded-md">
                                {m}
                              </span>
                            ))}
                            {exercise.maleGifUrl && (
                              <span className="text-[9px] font-mono font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-500/30 px-1.5 py-0.5 rounded-md" title="Has dedicated Male GIF">
                                M GIF
                              </span>
                            )}
                            {exercise.femaleGifUrl && (
                              <span className="text-[9px] font-mono font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 px-1.5 py-0.5 rounded-md" title="Has dedicated Female GIF">
                                F GIF
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <select
                              value={exercise.genderSuitability || "Unisex"}
                              onChange={(e) => handleSetAudience(exercise, e.target.value as any)}
                              className={`px-2 py-0.5 rounded-full border text-[9px] font-mono font-bold uppercase transition-colors cursor-pointer ${
                                exercise.genderSuitability === "Women"
                                  ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
                                  : exercise.genderSuitability === "Men"
                                  ? "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30"
                                  : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                              }`}
                              title="Set workout target audience"
                            >
                              <option value="Unisex" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">👥 Unisex</option>
                              <option value="Men" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">⚡ Men</option>
                              <option value="Women" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">🌸 Women</option>
                            </select>
                            {exercise.genderSuitability === "Women" && (
                              <button
                                type="button"
                                onClick={() => handleSetAudience(exercise, "Unisex")}
                                className="text-[8px] text-cyan-700 dark:text-cyan-400 hover:text-cyan-900 dark:hover:text-cyan-300 underline font-medium cursor-pointer"
                                title="Remove female tag"
                              >
                                Unisex
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="p-3.5 pt-2.5 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-2 mt-2">
                  <button
                    onClick={() => handleStartQuickEdit(exercise)}
                    className="min-h-[34px] text-[11px] font-bold text-[#525252] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 px-2.5 py-1.5 rounded-xl flex items-center gap-1 transition cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Quick Edit
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEdit(exercise)}
                      className="min-h-[34px] bg-[#E53935] hover:bg-[#C62828] text-white text-[11px] font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 transition cursor-pointer"
                    >
                      Edit All
                    </button>
                    <button
                      onClick={() => {
                        setDeleteModalTarget({
                          id: exercise.id,
                          name: exercise.name,
                          category: exercise.category,
                          muscleGroup: exercise.muscleGroups,
                          equipment: exercise.equipment,
                          sets: exercise.recommendedSets,
                          reps: exercise.recommendedReps
                        });
                      }}
                      className="min-h-[34px] min-w-[34px] text-[#737373] dark:text-neutral-500 hover:text-[#E53935] p-1.5 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {filteredExercises.length > visibleCount && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 30)}
              className="min-h-[42px] px-5 py-2.5 rounded-2xl bg-white dark:bg-[#18181D] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider cursor-pointer transition"
            >
              Load More Workouts ({filteredExercises.length - visibleCount} remaining)
            </button>
          </div>
        )}
        </div>
      )}
      </>
      )}

      {/* =========================================================================
          FULL EDIT MODAL
          ========================================================================= */}
      {editingExercise && (
        <div className="fixed inset-0 z-[80] bg-black/75 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-2xl max-w-2xl w-full p-5 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto text-left text-[#171717] dark:text-neutral-100">
            
            <div className="flex justify-between items-center border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
              <div>
                <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-wider">Exercise Customizer</span>
                <h3 className="text-xl font-black text-[#171717] dark:text-white uppercase">Edit Workout Details</h3>
              </div>
              <button
                onClick={() => setEditingExercise(null)}
                className="text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editSuccessMsg && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> {editSuccessMsg}
              </div>
            )}

            <div className="space-y-4">
              {/* Workout Name */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Workout Name *</label>
                <input
                  type="text"
                  value={editForm.name || ""}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  placeholder="e.g., Incline Dumbbell Press"
                  className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                />
              </div>

              {/* Sets and Reps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Recommended Sets *</label>
                  <input
                    type="text"
                    value={editForm.recommendedSets || ""}
                    onChange={(e) => setEditForm({ ...editForm, recommendedSets: e.target.value })}
                    placeholder="e.g., 3-4 Sets"
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Recommended Reps *</label>
                  <input
                    type="text"
                    value={editForm.recommendedReps || ""}
                    onChange={(e) => setEditForm({ ...editForm, recommendedReps: e.target.value })}
                    placeholder="e.g., 8-12 Reps or 45s"
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Category, Difficulty & Estimated Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Category</label>
                  <select
                    value={editForm.category || "Gym Workouts"}
                    onChange={(e) => {
                      const cat = e.target.value;
                      const updatedMuscles = [...(editForm.muscleGroups || [])];
                      if (cat === "Biceps" && !updatedMuscles.includes("Biceps")) updatedMuscles.push("Biceps");
                      if (cat === "Triceps" && !updatedMuscles.includes("Triceps")) updatedMuscles.push("Triceps");
                      setEditForm({ ...editForm, category: cat, muscleGroups: updatedMuscles });
                    }}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
                  >
                    {CATEGORIES.filter(c => c !== "All").map(cat => (
                      <option key={cat} value={cat} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">{cat}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {["Biceps", "Triceps", "Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Cardio"].map(quickCat => (
                      <button
                        key={quickCat}
                        type="button"
                        onClick={() => {
                          const updatedMuscles = [...(editForm.muscleGroups || [])];
                          if ((quickCat === "Biceps" || quickCat === "Triceps") && !updatedMuscles.includes(quickCat)) {
                            updatedMuscles.push(quickCat);
                          }
                          setEditForm({ ...editForm, category: quickCat, muscleGroups: updatedMuscles });
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                          editForm.category === quickCat
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {quickCat}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Difficulty</label>
                  <select
                    value={editForm.difficulty || "Intermediate"}
                    onChange={(e) => setEditForm({ ...editForm, difficulty: e.target.value as any })}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
                  >
                    <option value="Beginner" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Beginner</option>
                    <option value="Intermediate" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Intermediate</option>
                    <option value="Advanced" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Duration (Mins)</label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={editForm.durationMinutes || 10}
                    onChange={(e) => setEditForm({ ...editForm, durationMinutes: parseInt(e.target.value) || 10 })}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Location Suitability (Gym vs Home) */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Training Facility Suitability</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Gym", "Home", "Both"] as const).map(loc => {
                    const isSelected = (editForm.locationSuitability || "Gym") === loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setEditForm({ ...editForm, locationSuitability: loc })}
                        className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {loc === "Both" ? "Gym & Home (Both)" : loc}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Muscle Groups Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Target Muscle Groups <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MUSCLE_OPTIONS.map(muscle => {
                    const selectedMuscles = editForm.muscleGroups || [];
                    const isSelected = selectedMuscles.includes(muscle);
                    return (
                      <button
                        key={muscle}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedMuscles.filter(m => m !== muscle)
                            : [...selectedMuscles, muscle];
                          setEditForm({ ...editForm, muscleGroups: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {muscle}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Equipment Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Equipment Required <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EQUIPMENT_OPTIONS.map(eq => {
                    const selectedEq = editForm.equipment || [];
                    const isSelected = selectedEq.includes(eq);
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedEq.filter(item => item !== eq)
                            : [...selectedEq, eq];
                          setEditForm({ ...editForm, equipment: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-blue-600 text-white border-blue-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audience & Gender Suitability */}
              <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="block text-xs font-black uppercase text-[#171717] dark:text-white">
                    Workout Target Audience (Admin Controlled)
                  </label>
                  <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 font-bold">
                    Defaults to Unisex / Universal
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditForm({
                        ...editForm,
                        genderSuitability: "Unisex",
                        womenCategories: [],
                        programAssignments: (editForm.programAssignments || []).filter(p => !p.toLowerCase().includes("women"))
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      editForm.genderSuitability === "Unisex" || (!editForm.genderSuitability && (!editForm.womenCategories || editForm.womenCategories.length === 0))
                        ? "bg-[#E53935] text-white border-[#E53935]"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>👥 Unisex / All</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditForm({
                        ...editForm,
                        genderSuitability: "Men",
                        womenCategories: [],
                        programAssignments: (editForm.programAssignments || []).filter(p => !p.toLowerCase().includes("women"))
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      editForm.genderSuitability === "Men"
                        ? "bg-amber-600 text-white border-amber-500"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>⚡ Men Focused</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const progs = editForm.programAssignments || [];
                      const hasWomen = progs.includes("Women Confidence Program (180 Days)");
                      setEditForm({
                        ...editForm,
                        genderSuitability: "Women",
                        womenCategories: editForm.womenCategories?.length ? editForm.womenCategories : ["Full Body Tone", "Glute & Lower Body Shaping"],
                        programAssignments: hasWomen ? progs : [...progs, "Women Confidence Program (180 Days)"]
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      editForm.genderSuitability === "Women" || (editForm.womenCategories && editForm.womenCategories.length > 0)
                        ? "bg-rose-600 text-white border-rose-500"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>🌸 Women Focused</span>
                  </button>
                </div>

                {/* Real-time Blocklist Warning if marked as Women */}
                {(() => {
                  const probe = `${editForm.name || ""} ${editForm.category || ""}`.toLowerCase();
                  const matched = STRONG_MEN_EXERCISE_BLOCKLIST.find(b => probe.includes(b));
                  if (matched && (editForm.genderSuitability === "Women" || (editForm.womenCategories && editForm.womenCategories.length > 0))) {
                    return (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>
                          <strong>Women's Program Exclusion Notice:</strong> This exercise name contains '<strong>{matched}</strong>' (heavy bodybuilding movement). The Women Confidence Program engine strictly excludes this movement.
                        </span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Program Assignments */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Program Category Inclusions <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {availableProgramOptions.map(prog => {
                    const selectedProgs = editForm.programAssignments || [];
                    const isSelected = selectedProgs.includes(prog);
                    return (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedProgs.filter(p => p !== prog)
                            : [...selectedProgs, prog];
                          setEditForm({ ...editForm, programAssignments: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-amber-600 text-white border-amber-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {prog}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Women's Categories Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Women's Workout Focus <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WOMEN_CATEGORY_OPTIONS.map(wCat => {
                    const selectedWCats = editForm.womenCategories || [];
                    const isSelected = selectedWCats.includes(wCat);
                    return (
                      <button
                        key={wCat}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedWCats.filter(w => w !== wCat)
                            : [...selectedWCats, wCat];
                          setEditForm({ ...editForm, womenCategories: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-rose-600 text-white border-rose-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {wCat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Goal Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Target Goals <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_OPTIONS.map(goal => {
                    const selectedGoals = editForm.goals || [];
                    const isSelected = selectedGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedGoals.filter(g => g !== goal)
                            : [...selectedGoals, goal];
                          setEditForm({ ...editForm, goals: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-emerald-600 text-white border-emerald-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {goal}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Media Preview & Upload */}
              <div className="space-y-2 bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300">Workout Image / Video</label>
                
                <div className="flex items-center gap-4">
                  <div className="w-24 h-24 rounded-2xl bg-[#111] overflow-hidden shrink-0 relative border border-neutral-300 dark:border-neutral-800">
                    <UnifiedExerciseMedia
                      exerciseId={editingExercise?.id}
                      exerciseName={editForm.name || editingExercise?.name || "Preview"}
                      mediaUrl={editForm.customMediaUrl || editingExercise?.gifUrl || editingExercise?.imageUrl}
                      fitContainer={true}
                      priority={true}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="space-y-2 flex-1 min-w-0">
                    <input
                      type="text"
                      placeholder="Paste Image/GIF/Video URL"
                      value={editForm.customMediaUrl || ""}
                      onChange={(e) => setEditForm({ ...editForm, customMediaUrl: e.target.value })}
                      className={`w-full min-h-[40px] bg-white dark:bg-[#121216] border rounded-xl px-3 py-2 text-xs font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none ${
                        editModalDuplicateGifMatch ? "border-[#E53935]" : "border-[#D4D4D4] dark:border-neutral-700 focus:border-[#E53935]"
                      }`}
                    />
                    
                    <label className="inline-flex items-center gap-1.5 min-h-[40px] bg-white dark:bg-[#121216] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-[#F4D06F]" />
                      Upload from Device
                      <input 
                        type="file" 
                        accept="image/*,video/*" 
                        onChange={(e) => handleModalFileUpload(e, false)} 
                        className="hidden" 
                      />
                    </label>
                  </div>
                </div>

                {editModalDuplicateGifMatch && (
                  <div className="mt-2 p-3 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-[#E53935]/40 rounded-xl text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-bold text-red-700 dark:text-red-300">{formatWorkoutExistsError(editModalDuplicateGifMatch)}.</strong> Each workout must have a unique GIF.
                    </div>
                  </div>
                )}

                {/* Gender-Specific GIF / Video Media (used by AI Workout Generator for Men & Women) */}
                <div className="pt-3 mt-3 border-t border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Male Media */}
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-[#121216] border border-sky-200 dark:border-sky-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase text-sky-700 dark:text-sky-300">Male GIF / Video</span>
                      {editForm.maleGifUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            if (pendingEditMaleFile?.previewUrl) URL.revokeObjectURL(pendingEditMaleFile.previewUrl);
                            setPendingEditMaleFile(null);
                            setEditForm({ ...editForm, maleGifUrl: "" });
                          }}
                          className="text-[10px] font-bold text-neutral-500 hover:text-red-500 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-14 h-14 rounded-lg bg-[#111] overflow-hidden shrink-0 border border-neutral-300 dark:border-neutral-800">
                        {editForm.maleGifUrl ? (
                          <UnifiedExerciseMedia
                            exerciseName={`${editForm.name || "Exercise"} (Male)`}
                            mediaUrl={editForm.maleGifUrl}
                            fitContainer={true}
                            priority={true}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-neutral-500 text-center px-1">
                            Uses Default
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <input
                          type="text"
                          placeholder="Male GIF / Video URL"
                          value={editForm.maleGifUrl || ""}
                          onChange={(e) => setEditForm({ ...editForm, maleGifUrl: e.target.value })}
                          className="w-full min-h-[34px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#171717] dark:text-white focus:border-sky-500 outline-none"
                        />
                        <label className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-300 cursor-pointer hover:underline">
                          <ImageIcon className="w-3 h-3" />
                          Upload Male GIF
                          <input
                            type="file"
                            accept="image/*,video/*"
                            onChange={(e) => handleGenderMediaUpload(e, "male", false)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Female Media */}
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-[#121216] border border-rose-200 dark:border-rose-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase text-rose-700 dark:text-rose-300">Female GIF / Video</span>
                      {editForm.femaleGifUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            if (pendingEditFemaleFile?.previewUrl) URL.revokeObjectURL(pendingEditFemaleFile.previewUrl);
                            setPendingEditFemaleFile(null);
                            setEditForm({ ...editForm, femaleGifUrl: "" });
                          }}
                          className="text-[10px] font-bold text-neutral-500 hover:text-red-500 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="w-14 h-14 rounded-lg bg-[#111] overflow-hidden shrink-0 border border-neutral-300 dark:border-neutral-800">
                        {editForm.femaleGifUrl ? (
                          <UnifiedExerciseMedia
                            exerciseName={`${editForm.name || "Exercise"} (Female)`}
                            mediaUrl={editForm.femaleGifUrl}
                            fitContainer={true}
                            priority={true}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-neutral-500 text-center px-1">
                            Uses Default
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <input
                          type="text"
                          placeholder="Female GIF / Video URL"
                          value={editForm.femaleGifUrl || ""}
                          onChange={(e) => setEditForm({ ...editForm, femaleGifUrl: e.target.value })}
                          className="w-full min-h-[34px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#171717] dark:text-white focus:border-rose-500 outline-none"
                        />
                        <label className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer hover:underline">
                          <ImageIcon className="w-3 h-3" />
                          Upload Female GIF
                          <input
                            type="file"
                            accept="image/*,video/*"
                            onChange={(e) => handleGenderMediaUpload(e, "female", false)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
                <p className="text-[10px] text-neutral-500 font-medium">
                  Optional: Assign separate Male and Female demo GIFs so the AI generator automatically picks the right demonstration for men and women.
                </p>
              </div>

              {/* Admin-Managed Exercise Form & Equipment Instructions */}
              {(() => {
                const editFormInstructions = clampFormInstructionsInput(editForm.formInstructions || "");
                return (
                  <div className="space-y-2 bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="edit-modal-form-instructions"
                        className="block text-xs font-black uppercase tracking-wide text-[#171717] dark:text-white"
                      >
                        {FORM_INSTRUCTIONS_LABEL}
                      </label>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                          editFormInstructions.length >= FORM_INSTRUCTIONS_MAX_LENGTH
                            ? "text-[#E53935]"
                            : editFormInstructions.length >= 175
                            ? "text-amber-600 dark:text-[#F4D06F]"
                            : "text-neutral-500 dark:text-neutral-400"
                        }`}
                      >
                        {formatFormInstructionsCounter(editFormInstructions)}
                      </span>
                    </div>
                    <textarea
                      id="edit-modal-form-instructions"
                      rows={3}
                      maxLength={FORM_INSTRUCTIONS_MAX_LENGTH}
                      placeholder={FORM_INSTRUCTIONS_PLACEHOLDER}
                      value={editFormInstructions}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          formInstructions: clampFormInstructionsInput(e.target.value)
                        })
                      }
                      className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#171717] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E53935] resize-none leading-relaxed"
                    />
                  </div>
                );
              })()}

              {/* Premium Tier Toggle */}
              <div className="flex items-center justify-between p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                <div>
                  <span className="block text-xs font-black uppercase text-[#171717] dark:text-white">Premium Workout Lock</span>
                  <span className="block text-[11px] text-neutral-600 dark:text-neutral-400">Requires active athlete membership to unlock</span>
                </div>
                <input
                  type="checkbox"
                  checked={editForm.isPremium || false}
                  onChange={(e) => setEditForm({ ...editForm, isPremium: e.target.checked })}
                  className="w-5 h-5 accent-[#E53935] rounded cursor-pointer"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalTarget({
                    id: editingExercise.id,
                    name: editingExercise.name,
                    category: editingExercise.category,
                    muscleGroup: editingExercise.muscleGroups,
                    equipment: editingExercise.equipment,
                    sets: editingExercise.recommendedSets,
                    reps: editingExercise.recommendedReps
                  });
                  setEditingExercise(null);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer border border-red-200 dark:border-[#E53935]/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Workout
              </button>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setEditingExercise(null)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold text-xs hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isSavingEdit}
                  className="min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase tracking-wider text-xs px-6 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer"
                >
                  {isSavingEdit ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Save Changes
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* =========================================================================
          ADD NEW WORKOUT MODAL
          ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/75 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-2xl max-w-2xl w-full p-5 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto text-left text-[#171717] dark:text-neutral-100">
            
            <div className="flex justify-between items-center border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
              <div>
                <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-wider">New Exercise</span>
                <h3 className="text-xl font-black text-[#171717] dark:text-white uppercase">Create Workout</h3>
              </div>
              <button
                onClick={handleCloseAddModal}
                className="text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl cursor-pointer transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Workout Name */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300">Workout Name *</label>
                </div>
                <input
                  type="text"
                  value={newWorkout.name || ""}
                  onChange={(e) => setNewWorkout({ ...newWorkout, name: e.target.value })}
                  placeholder="e.g., Bulgarian Split Squats"
                  className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] transition"
                />
              </div>

              {/* Sets and Reps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Recommended Sets *</label>
                  <input
                    type="text"
                    value={newWorkout.recommendedSets || "3-4"}
                    onChange={(e) => setNewWorkout({ ...newWorkout, recommendedSets: e.target.value })}
                    placeholder="e.g., 3-4 Sets"
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Recommended Reps *</label>
                  <input
                    type="text"
                    value={newWorkout.recommendedReps || "10-12"}
                    onChange={(e) => setNewWorkout({ ...newWorkout, recommendedReps: e.target.value })}
                    placeholder="e.g., 10-12 Reps"
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Category, Difficulty & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Category *</label>
                  <select
                    value={newWorkout.category || "Gym Workouts"}
                    onChange={(e) => {
                      const cat = e.target.value;
                      const updatedMuscles = [...(newWorkout.muscleGroups || [])];
                      if (cat === "Biceps" && !updatedMuscles.includes("Biceps")) updatedMuscles.push("Biceps");
                      if (cat === "Triceps" && !updatedMuscles.includes("Triceps")) updatedMuscles.push("Triceps");
                      setNewWorkout({ ...newWorkout, category: cat, muscleGroups: updatedMuscles });
                    }}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
                  >
                    {CATEGORIES.filter(c => c !== "All").map(cat => (
                      <option key={cat} value={cat} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">{cat}</option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {["Biceps", "Triceps", "Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Cardio"].map(quickCat => (
                      <button
                        key={quickCat}
                        type="button"
                        onClick={() => {
                          const updatedMuscles = [...(newWorkout.muscleGroups || [])];
                          if ((quickCat === "Biceps" || quickCat === "Triceps") && !updatedMuscles.includes(quickCat)) {
                            updatedMuscles.push(quickCat);
                          }
                          setNewWorkout({ ...newWorkout, category: quickCat, muscleGroups: updatedMuscles });
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                          newWorkout.category === quickCat
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {quickCat}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Difficulty</label>
                  <select
                    value={newWorkout.difficulty || "Intermediate"}
                    onChange={(e) => setNewWorkout({ ...newWorkout, difficulty: e.target.value as any })}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] cursor-pointer"
                  >
                    <option value="Beginner" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Beginner</option>
                    <option value="Intermediate" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Intermediate</option>
                    <option value="Advanced" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Duration (Mins)</label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={newWorkout.durationMinutes || 10}
                    onChange={(e) => setNewWorkout({ ...newWorkout, durationMinutes: parseInt(e.target.value) || 10 })}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Location Suitability (Gym vs Home) */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">Training Facility Suitability</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Gym", "Home", "Both"] as const).map(loc => {
                    const isSelected = (newWorkout.locationSuitability || "Gym") === loc;
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setNewWorkout({ ...newWorkout, locationSuitability: loc })}
                        className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {loc === "Both" ? "Gym & Home (Both)" : loc}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Muscle Groups Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Target Muscle Groups <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MUSCLE_OPTIONS.map(muscle => {
                    const selectedMuscles = newWorkout.muscleGroups || [];
                    const isSelected = selectedMuscles.includes(muscle);
                    return (
                      <button
                        key={muscle}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedMuscles.filter(m => m !== muscle)
                            : [...selectedMuscles, muscle];
                          setNewWorkout({ ...newWorkout, muscleGroups: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {muscle}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Equipment Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Equipment Required <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EQUIPMENT_OPTIONS.map(eq => {
                    const selectedEq = newWorkout.equipment || [];
                    const isSelected = selectedEq.includes(eq);
                    return (
                      <button
                        key={eq}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedEq.filter(item => item !== eq)
                            : [...selectedEq, eq];
                          setNewWorkout({ ...newWorkout, equipment: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-blue-600 text-white border-blue-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {eq}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Audience & Gender Suitability */}
              <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="block text-xs font-black uppercase text-[#171717] dark:text-white">
                    Workout Target Audience (Admin Controlled)
                  </label>
                  <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 font-bold">
                    Defaults to Unisex / Universal
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewWorkout({
                        ...newWorkout,
                        genderSuitability: "Unisex",
                        womenCategories: [],
                        programAssignments: (newWorkout.programAssignments || []).filter(p => !p.toLowerCase().includes("women"))
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      newWorkout.genderSuitability === "Unisex" || (!newWorkout.genderSuitability && (!newWorkout.womenCategories || newWorkout.womenCategories.length === 0))
                        ? "bg-[#E53935] text-white border-[#E53935]"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>👥 Unisex / All</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setNewWorkout({
                        ...newWorkout,
                        genderSuitability: "Men",
                        womenCategories: [],
                        programAssignments: (newWorkout.programAssignments || []).filter(p => !p.toLowerCase().includes("women"))
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      newWorkout.genderSuitability === "Men"
                        ? "bg-amber-600 text-white border-amber-500"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Dumbbell className="w-3.5 h-3.5" />
                    <span>💪 Men Focused</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const progs = newWorkout.programAssignments || [];
                      const hasWomen = progs.includes("Women Confidence Program (180 Days)");
                      setNewWorkout({
                        ...newWorkout,
                        genderSuitability: "Women",
                        womenCategories: newWorkout.womenCategories?.length ? newWorkout.womenCategories : ["Full Body Tone", "Glute & Lower Body Shaping"],
                        programAssignments: hasWomen ? progs : [...progs, "Women Confidence Program (180 Days)"]
                      });
                    }}
                    className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                      newWorkout.genderSuitability === "Women" || (newWorkout.womenCategories && newWorkout.womenCategories.length > 0)
                        ? "bg-rose-600 text-white border-rose-500"
                        : "bg-white dark:bg-[#121216] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>🌸 Women Focused</span>
                  </button>
                </div>
              </div>

              {/* Program Assignments */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Program Category Inclusions <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {availableProgramOptions.map(prog => {
                    const selectedProgs = newWorkout.programAssignments || [];
                    const isSelected = selectedProgs.includes(prog);
                    return (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedProgs.filter(p => p !== prog)
                            : [...selectedProgs, prog];
                          setNewWorkout({ ...newWorkout, programAssignments: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-amber-600 text-white border-amber-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {prog}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Women's Categories Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Women's Workout Focus <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WOMEN_CATEGORY_OPTIONS.map(wCat => {
                    const selectedWCats = newWorkout.womenCategories || [];
                    const isSelected = selectedWCats.includes(wCat);
                    return (
                      <button
                        key={wCat}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedWCats.filter(w => w !== wCat)
                            : [...selectedWCats, wCat];
                          setNewWorkout({ ...newWorkout, womenCategories: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-rose-600 text-white border-rose-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {wCat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Goal Assignment */}
              <div>
                <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Target Goals <span className="text-[10px] text-neutral-500 font-normal font-mono">(Multi-Select)</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_OPTIONS.map(goal => {
                    const selectedGoals = newWorkout.goals || [];
                    const isSelected = selectedGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => {
                          const updated = isSelected 
                            ? selectedGoals.filter(g => g !== goal)
                            : [...selectedGoals, goal];
                          setNewWorkout({ ...newWorkout, goals: updated });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-emerald-600 text-white border-emerald-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-neutral-700 dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        {goal}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Image / GIF / Video */}
              <div className="space-y-2 bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="block text-xs font-black uppercase text-neutral-700 dark:text-neutral-300">Workout Image / GIF URL</label>
                  {newModalDuplicateGifMatch && (
                    <span className="text-[11px] font-bold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-[#E53935]/40 px-2 py-0.5 rounded-md flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 text-[#E53935]" />
                      GIF Already Exists
                    </span>
                  )}
                </div>
                
                <div className="flex items-center gap-4">
                  <div className="w-24 h-24 rounded-2xl bg-[#111] overflow-hidden shrink-0 relative border border-neutral-300 dark:border-neutral-800">
                    <UnifiedExerciseMedia
                      exerciseName={newWorkout.name || "New Workout Preview"}
                      mediaUrl={newMediaInput || newWorkout.customMediaUrl}
                      fitContainer={true}
                      priority={true}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="space-y-2 flex-1 min-w-0">
                    <input
                      type="text"
                      placeholder="Paste unique Image or GIF URL"
                      value={newMediaInput}
                      onChange={(e) => setNewMediaInput(e.target.value)}
                      className={`w-full min-h-[40px] bg-white dark:bg-[#121216] border rounded-xl px-3 py-2 text-xs font-bold text-[#171717] dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 focus:outline-none ${
                        newModalDuplicateGifMatch ? "border-[#E53935]" : "border-[#D4D4D4] dark:border-neutral-700 focus:border-[#E53935]"
                      }`}
                    />
                    
                    <label className="inline-flex items-center gap-1.5 min-h-[40px] bg-white dark:bg-[#121216] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-[#F4D06F]" />
                      Upload from Device
                      <input 
                        type="file" 
                        accept="image/*,video/*" 
                        onChange={(e) => handleModalFileUpload(e, true)} 
                        className="hidden" 
                      />
                    </label>
                  </div>
                </div>

                {/* Gender-Specific GIF / Video Media (New Workout Modal) */}
                <div className="pt-3 mt-3 border-t border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-[#121216] border border-sky-200 dark:border-sky-900/50">
                    <span className="block text-[11px] font-black uppercase text-sky-700 dark:text-sky-300">Male GIF / Video</span>
                    <input
                      type="text"
                      placeholder="Male GIF / Video URL"
                      value={newWorkout.maleGifUrl || ""}
                      onChange={(e) => setNewWorkout({ ...newWorkout, maleGifUrl: e.target.value })}
                      className="w-full min-h-[34px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#171717] dark:text-white focus:border-sky-500 outline-none"
                    />
                    <label className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-300 cursor-pointer hover:underline">
                      <ImageIcon className="w-3 h-3" />
                      Upload Male GIF
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={(e) => handleGenderMediaUpload(e, "male", true)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="space-y-2 p-3 rounded-xl bg-white dark:bg-[#121216] border border-rose-200 dark:border-rose-900/50">
                    <span className="block text-[11px] font-black uppercase text-rose-700 dark:text-rose-300">Female GIF / Video</span>
                    <input
                      type="text"
                      placeholder="Female GIF / Video URL"
                      value={newWorkout.femaleGifUrl || ""}
                      onChange={(e) => setNewWorkout({ ...newWorkout, femaleGifUrl: e.target.value })}
                      className="w-full min-h-[34px] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#171717] dark:text-white focus:border-rose-500 outline-none"
                    />
                    <label className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer hover:underline">
                      <ImageIcon className="w-3 h-3" />
                      Upload Female GIF
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={(e) => handleGenderMediaUpload(e, "female", true)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {newModalDuplicateGifMatch && (
                  <div className="mt-2 p-3 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-[#E53935]/40 rounded-xl text-xs text-red-800 dark:text-red-200 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-bold text-red-700 dark:text-red-300">{formatWorkoutExistsError(newModalDuplicateGifMatch)}.</strong> Only non-duplicate workout GIFs can be added.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseAddModal();
                        handleOpenEdit(newModalDuplicateGifMatch);
                      }}
                      className="shrink-0 bg-[#E53935] hover:bg-[#C62828] text-white font-bold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer transition"
                    >
                      Edit Existing
                    </button>
                  </div>
                )}
              </div>

              {/* Admin-Managed Exercise Form & Equipment Instructions */}
              {(() => {
                const newFormInstructions = clampFormInstructionsInput(newWorkout.formInstructions || "");
                return (
                  <div className="space-y-2 bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="add-new-modal-form-instructions"
                        className="block text-xs font-black uppercase tracking-wide text-[#171717] dark:text-white"
                      >
                        {FORM_INSTRUCTIONS_LABEL}
                      </label>
                      <span
                        className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                          newFormInstructions.length >= FORM_INSTRUCTIONS_MAX_LENGTH
                            ? "text-[#E53935]"
                            : newFormInstructions.length >= 175
                            ? "text-amber-600 dark:text-[#F4D06F]"
                            : "text-neutral-500 dark:text-neutral-400"
                        }`}
                      >
                        {formatFormInstructionsCounter(newFormInstructions)}
                      </span>
                    </div>
                    <textarea
                      id="add-new-modal-form-instructions"
                      rows={3}
                      maxLength={FORM_INSTRUCTIONS_MAX_LENGTH}
                      placeholder={FORM_INSTRUCTIONS_PLACEHOLDER}
                      value={newFormInstructions}
                      onChange={(e) =>
                        setNewWorkout({
                          ...newWorkout,
                          formInstructions: clampFormInstructionsInput(e.target.value)
                        })
                      }
                      className="w-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-xl px-3.5 py-2.5 text-xs font-medium text-[#171717] dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E53935] resize-none leading-relaxed"
                    />
                  </div>
                );
              })()}

              {/* Premium Toggle */}
              <div className="flex items-center justify-between p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                <div>
                  <span className="block text-xs font-black uppercase text-[#171717] dark:text-white">Make Workout Premium</span>
                  <span className="block text-[11px] text-neutral-600 dark:text-neutral-400">Accessible only to active subscribing athletes</span>
                </div>
                <input
                  type="checkbox"
                  checked={newWorkout.isPremium !== undefined ? newWorkout.isPremium : true}
                  onChange={(e) => setNewWorkout({ ...newWorkout, isPremium: e.target.checked })}
                  className="w-5 h-5 accent-[#E53935] rounded cursor-pointer"
                />
              </div>

              {cloudErrorMsg && (
                <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-[#E53935]/40 rounded-xl text-xs font-bold text-red-800 dark:text-red-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#E53935] shrink-0" />
                  <span>{cloudErrorMsg}</span>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex gap-3 justify-end pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
              <button
                onClick={handleCloseAddModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold text-xs hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNewWorkout}
                disabled={isSavingNew || Boolean(newModalDuplicateGifMatch)}
                className="min-h-[44px] bg-[#E53935] hover:bg-[#C62828] disabled:opacity-50 text-white font-black uppercase tracking-wider text-xs px-6 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer"
              >
                {isSavingNew ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Create Workout
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal */}
      <DeleteWorkoutConfirmModal
        isOpen={!!deleteModalTarget}
        target={deleteModalTarget}
        isLoading={isDeletingWorkout}
        usageSummary={deleteModalTarget ? findExerciseUsageAcrossPrograms(deleteModalTarget.id, deleteModalTarget.name) : null}
        onConfirm={() => handleConfirmDeleteWorkout(deleteModalTarget)}
        onDeleteOnly={() => handleConfirmDeleteWorkout(deleteModalTarget)}
        onCancel={() => setDeleteModalTarget(null)}
      />

      {/* Purge Result Modal */}
      {purgeResult && (
        <div className="fixed inset-0 z-[80] bg-black/75 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#121216] rounded-3xl max-w-xl w-full border border-[#E5E5E5] dark:border-neutral-800 shadow-2xl p-6 sm:p-7 space-y-5 animate-scale-up text-[#171717] dark:text-neutral-100">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                  purgeResult.deletedCount > 0 ? "bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/30 text-amber-600 dark:text-amber-400" : "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                }`}>
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase font-sans">
                    {purgeResult.deletedCount > 0 ? "Restricted Home Workouts Purged" : "Home Workout Audit Clean"}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums mt-0.5">
                    {purgeResult.scannedCount} entries scanned across database
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPurgeResult(null)}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-xl hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
              {purgeResult.message}
            </div>

            {purgeResult.deletedWorkouts.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                <div className="text-[11px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">
                  Deleted Restricted Items ({purgeResult.deletedWorkouts.length})
                </div>
                {purgeResult.deletedWorkouts.map((item, idx) => (
                  <div key={idx} className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-[#E53935]/30 rounded-xl text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-[#171717] dark:text-white">
                      <span>{item.name}</span>
                      <span className="text-[10px] font-mono text-[#E53935] uppercase font-black">{item.category}</span>
                    </div>
                    <div className="text-[11px] text-red-700 dark:text-red-300 font-medium">
                      ⚠️ {item.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setPurgeResult(null)}
                className="min-h-[44px] px-6 py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Archived / Deleted Exercises Recovery Modal */}
      {isArchiveModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/75 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#121216] rounded-3xl max-w-2xl w-full border border-[#E5E5E5] dark:border-neutral-800 shadow-2xl p-6 sm:p-7 space-y-5 max-h-[85vh] flex flex-col text-[#171717] dark:text-neutral-100">
            <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
              <div>
                <span className="text-[10px] font-mono font-black uppercase text-amber-700 dark:text-[#F4D06F] tracking-wider">Soft-Delete Recovery Vault</span>
                <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase font-sans">
                  Archived / Deleted Exercises
                </h3>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                  Restore any previously archived exercise back to the active catalog and Cloud Firestore.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsArchiveModalOpen(false)}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-xl hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {isLoadingArchived ? (
                <div className="py-10 text-center text-xs font-bold text-neutral-500 dark:text-neutral-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#E53935]" />
                  Loading archived exercises from Cloud Firestore...
                </div>
              ) : archivedExercises.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                  No archived or deleted exercises found.
                </div>
              ) : (
                archivedExercises.map((item) => {
                  const docId = item.docId || item.id;
                  const isRestoring = restoringDocId === docId;
                  return (
                    <div
                      key={docId}
                      className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-black text-[#171717] dark:text-white truncate">
                          {item.name || item.archivedExercise?.name || docId}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono mt-0.5 truncate">
                          ID: {item.id || docId} {item.deletedAt ? `• Archived ${new Date(item.deletedAt).toLocaleDateString()}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isRestoring}
                        onClick={() => handleRestoreArchivedExercise(item)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {isRestoring ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                        <span>{isRestoring ? "Restoring..." : "Restore Exercise"}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
              <button
                type="button"
                onClick={loadArchivedExercises}
                disabled={isLoadingArchived}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingArchived ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setIsArchiveModalOpen(false)}
                className="min-h-[40px] px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
