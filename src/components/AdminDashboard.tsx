import React, { useState, useEffect, useMemo, useDeferredValue } from "react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { 
  Users, Sparkles, Dumbbell, ShieldCheck, UserCheck, Trash2, ArrowUpDown, Key, ToggleLeft, ToggleRight,
  Check, Copy, Link, Cpu, Globe, Activity, ChevronRight, AlertTriangle, Terminal, Settings, CreditCard, RefreshCw,
  Upload, Image as ImageIcon, Video, Search, Filter, Play, RotateCcw, CheckCircle2, Trophy, Layers, Edit3,
  SlidersHorizontal, CheckSquare, Eye, ExternalLink, ShoppingBag, Calendar, FileText, MessageSquareQuote,
  LayoutDashboard, Menu, X, PanelLeftClose, PanelLeftOpen, Footprints, Timer, Bell, ChefHat
} from "lucide-react";
import { TestimonialAdminManager } from "./TestimonialAdminManager";
import AdminAssetManager from "./AdminAssetManager";
import AdminOverviewTab from "./admin/AdminOverviewTab";
import AdminWorkoutEditor from "./admin/AdminWorkoutEditor";
import { AdminStoreManager } from "./admin/AdminStoreManager";
import { AdminPdfManager } from "./admin/AdminPdfManager";
import AdminCardioManager from "./admin/AdminCardioManager";
import AdminProgramManager from "./admin/AdminProgramManager";
import AdminTimerSettingsPanel from "./admin/AdminTimerSettingsPanel";
import AdminNotificationsPanel from "./admin/AdminNotificationsPanel";
import AdminStrengthPanel from "./admin/AdminStrengthPanel";
import AdminSubscriptionPricingPanel from "./admin/AdminSubscriptionPricingPanel";
import AdminNutritionCatalogManager from "./admin/AdminNutritionCatalogManager";
import AdminAiWorkoutRulesPanel from "./admin/AdminAiWorkoutRulesPanel";
import AdminGifCheckGrid from "./admin/AdminGifCheckGrid";
import AdminModerationPanel from "./admin/AdminModerationPanel";
import AdminDataSafetyPanel from "./admin/AdminDataSafetyPanel";
import { auth, db, getFirebaseIdToken, isMockFirebase, safeFirestoreSetDoc, subscribeAuthUid } from "../lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { sendEmailVerification } from "firebase/auth";
import { PREMIUM_CHALLENGES } from "./Premium90DayChallenge";
import { addDaysToLocalDateKey, getLocalDateKey } from "../utils/timezone";
import UnifiedExerciseMedia from "./UnifiedExerciseMedia";
import { AssetManifestService } from "../services/AssetManifestService";
import { uploadMediaToCloud, saveExerciseMediaToDatabase } from "../utils/mediaStorageService";
import { uploadAdminMedia, getAdminMediaUrl, resolveAdminMediaUrl } from "../lib/mediaStorage";
import { sendEmail } from "../services/emailNotificationService";
import { getSyncStatus, subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { getFirestoreDiagnostics, subscribeFirestoreDiagnostics, resetFirestoreUsageCounters } from "../lib/firestoreDiagnostics";
import { findExistingExerciseByGif, formatWorkoutExistsError, normalizeGifUrlForComparison } from "../utils/exerciseHydration";
import {
  FORM_INSTRUCTIONS_LABEL,
  FORM_INSTRUCTIONS_PLACEHOLDER,
  FORM_INSTRUCTIONS_MAX_LENGTH,
  clampFormInstructionsInput,
  formatFormInstructionsCounter,
  sanitizeFormInstructions
} from "../utils/formInstructions";

export default function AdminDashboard() {
  const { 
    user, 
    exercises, 
    allChallenges,
    allSystemUsers, 
    adminTogglePremium, 
    adminUpdateUserTier, 
    adminModifySubscription,
    adminSetUserAccountStatus,
    refreshAllSystemUsers,
    uploadExerciseMedia,
    editExercise,
    bulkDeleteExerciseMedia,
    purgeImportedExercises,
    loginWithGoogle
  } = useApp();
  
  const [userQuery, setUserQuery] = useState("");
  const [exerciseQuery, setExerciseQuery] = useState("");
  const [activeAdminTab, setActiveAdminTab] = useState<"overview" | "programs" | "ai-rules" | "moderation" | "data-safety" | "workouts" | "media" | "cardio" | "strength" | "nutrition-catalog" | "timer-settings" | "directory" | "store" | "paystack" | "printable-pdfs" | "testimonials" | "notifications">(() => {
    if (typeof window === "undefined") return "overview";
    try {
      const requested = window.sessionStorage.getItem("afh_admin_initial_tab");
      if (requested) {
        window.sessionStorage.removeItem("afh_admin_initial_tab");
        const allowed = new Set([
          "overview",
          "programs",
          "ai-rules",
          "moderation",
          "data-safety",
          "workouts",
          "media",
          "cardio",
          "strength",
          "nutrition-catalog",
          "timer-settings",
          "directory",
          "store",
          "paystack",
          "printable-pdfs",
          "testimonials",
          "notifications"
        ]);
        if (allowed.has(requested)) {
          return requested as "overview" | "programs" | "ai-rules" | "moderation" | "data-safety" | "workouts" | "media" | "cardio" | "strength" | "nutrition-catalog" | "timer-settings" | "directory" | "store" | "paystack" | "printable-pdfs" | "testimonials" | "notifications";
        }
      }
    } catch {
      // Ignore storage access restrictions
    }
    return "overview";
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState(() => getSyncStatus());
  const [fsDiag, setFsDiag] = useState(() => getFirestoreDiagnostics());
  const [usagePanelOpen, setUsagePanelOpen] = useState(false);
  const [liveAuthUid, setLiveAuthUid] = useState<string | null>(() => auth?.currentUser?.uid || null);
  const [authEmailVerified, setAuthEmailVerified] = useState<boolean>(() => Boolean(auth?.currentUser?.emailVerified));
  const [dbAdminConfirmed, setDbAdminConfirmed] = useState<boolean>(true);
  const [authRecoveryFeedback, setAuthRecoveryFeedback] = useState<string | null>(null);
  const [authRecoveryBusy, setAuthRecoveryBusy] = useState(false);

  useEffect(() => {
    const unsubSchedule = subscribeScheduleOverrides(() => {
      setSyncStatus(getSyncStatus());
    });
    const unsubDiag = subscribeFirestoreDiagnostics(() => {
      setFsDiag(getFirestoreDiagnostics());
      setSyncStatus(getSyncStatus());
    });
    const unsubAuth = subscribeAuthUid(async (uid) => {
      setLiveAuthUid(uid);
      const current = auth?.currentUser;
      const verified = Boolean(current?.emailVerified);
      setAuthEmailVerified(verified);

      if (!uid || isMockFirebase || !db) {
        setDbAdminConfirmed(false);
        return;
      }

      if (verified && isEmailAdmin(current?.email)) {
        setDbAdminConfirmed(true);
        safeFirestoreSetDoc(doc(db, "admins", uid), {
          uid,
          email: String(current?.email || "").toLowerCase().trim(),
          role: "admin",
          updatedAt: new Date().toISOString()
        }, { merge: true }).catch(() => {});
        return;
      }

      try {
        const [adminSnap, userSnap] = await Promise.all([
          getDoc(doc(db, "admins", uid)).catch(() => null),
          getDoc(doc(db, "users", uid)).catch(() => null)
        ]);
        const hasDbAdmin = Boolean(
          adminSnap?.exists() ||
          (userSnap?.exists() && (userSnap.data() as any)?.role === "admin")
        );
        setDbAdminConfirmed(hasDbAdmin);
      } catch {
        setDbAdminConfirmed(false);
      }
    });
    return () => {
      unsubSchedule();
      unsubDiag();
      unsubAuth();
    };
  }, []);

  const needsAdminAuthRecovery =
    !isMockFirebase && (!liveAuthUid || (!authEmailVerified && !dbAdminConfirmed));

  const handleRefreshAdminAuthSession = async () => {
    setAuthRecoveryBusy(true);
    setAuthRecoveryFeedback(null);
    try {
      if (auth?.currentUser) {
        await auth.currentUser.reload();
        await getFirebaseIdToken(true);
        const verified = Boolean(auth.currentUser.emailVerified);
        setAuthEmailVerified(verified);
        if (verified && isEmailAdmin(auth.currentUser.email) && db) {
          await safeFirestoreSetDoc(doc(db, "admins", auth.currentUser.uid), {
            uid: auth.currentUser.uid,
            email: String(auth.currentUser.email || "").toLowerCase().trim(),
            role: "admin",
            updatedAt: new Date().toISOString()
          }, { merge: true });
          setDbAdminConfirmed(true);
          setAuthRecoveryFeedback("Admin Firestore permissions verified and active.");
          return;
        }
      }
      setAuthRecoveryFeedback("Still waiting on email verification. Use Google Sign-In or open the link sent to your inbox.");
    } catch (err: any) {
      setAuthRecoveryFeedback(err?.message || "Could not refresh authentication session.");
    } finally {
      setAuthRecoveryBusy(false);
    }
  };

  const handleSendAdminVerificationEmail = async () => {
    if (!auth?.currentUser) return;
    setAuthRecoveryBusy(true);
    setAuthRecoveryFeedback(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthRecoveryFeedback(`Verification link sent to ${auth.currentUser.email}. Click it, then click Refresh Status.`);
    } catch (err: any) {
      setAuthRecoveryFeedback(err?.message || "Could not send verification email.");
    } finally {
      setAuthRecoveryBusy(false);
    }
  };

  // Media Manager Filters & Local Inputs
  const [mediaSearch, setMediaSearch] = useState("");
  const deferredMediaSearch = useDeferredValue(mediaSearch);
  const deferredExerciseQuery = useDeferredValue(exerciseQuery);
  const [mediaCategoryFilter, setMediaCategoryFilter] = useState("all");
  const [mediaStatusFilter, setMediaStatusFilter] = useState<"all" | "custom" | "default">("all");
  const [visibleMediaCount, setVisibleMediaCount] = useState(24);
  const [urlInputs, setUrlInputs] = useState<Record<string, string>>({});
  const [formInstructionDrafts, setFormInstructionDrafts] = useState<Record<string, string>>({});
  const [savingInstructionId, setSavingInstructionId] = useState<string | null>(null);
  const [savedInstructionId, setSavedInstructionId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [mediaUpdateSuccess, setMediaUpdateSuccess] = useState<string | null>(null);
  const [mediaViewMode, setMediaViewMode] = useState<"cards" | "check-grid">("cards");

  useEffect(() => {
    setVisibleMediaCount(24);
  }, [deferredMediaSearch, mediaCategoryFilter, mediaStatusFilter]);

  // Manual Enrollment Form States
  const [enrollUserUid, setEnrollUserUid] = useState("");
  const [enrollChallengeId, setEnrollChallengeId] = useState("lean_muscle");
  const [enrollDayNum, setEnrollDayNum] = useState(1);
  const [enrollCoach, setEnrollCoach] = useState("Coach Marcus");
  const [enrollFitnessLevel, setEnrollFitnessLevel] = useState<"Beginner" | "Intermediate" | "Advanced">("Intermediate");
  const [enrollGymOrHome, setEnrollGymOrHome] = useState<"Gym" | "Home">("Gym");
  const [enrollStatus, setEnrollStatus] = useState("");
  const [enrollLoading, setEnrollLoading] = useState(false);

  // Exercise Completion Congrats Email Trigger
  const [congratsEmailTo, setCongratsEmailTo] = useState("muzikworld08@gmail.com");
  const [congratsAthleteName, setCongratsAthleteName] = useState("Athlete");
  const [congratsProgram, setCongratsProgram] = useState("90-Day Immortal Strength Challenge");
  const [congratsDay, setCongratsDay] = useState(1);
  const [congratsCalories, setCongratsCalories] = useState(350);
  const [congratsLoading, setCongratsLoading] = useState(false);
  const [congratsStatus, setCongratsStatus] = useState<string | null>(null);

  const [mediaFeedback, setMediaFeedback] = useState<string | null>(null);
  const [confirmResetMediaId, setConfirmResetMediaId] = useState<string | null>(null);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [isBulkDeletingMedia, setIsBulkDeletingMedia] = useState(false);
  const [confirmBulkDeleteMedia, setConfirmBulkDeleteMedia] = useState(false);
  const [isPurgingImported, setIsPurgingImported] = useState(false);
  const [directoryFeedback, setDirectoryFeedback] = useState<string | null>(null);
  const [isRefreshingUsers, setIsRefreshingUsers] = useState(false);
  const [busyUserUid, setBusyUserUid] = useState<string | null>(null);

  const handleSendCongratsEmail = async () => {
    if (!congratsEmailTo) {
      setCongratsStatus("Please enter a valid recipient email address.");
      return;
    }
    setCongratsLoading(true);
    setCongratsStatus(null);
    try {
      const res = await sendEmail({
        to: congratsEmailTo,
        recipientName: congratsAthleteName,
        programName: congratsProgram,
        dayNumber: congratsDay,
        caloriesBurned: congratsCalories,
        exercisesCompleted: ["Barbell Back Squat", "Romanian Deadlift", "Dumbbell Walking Lunges"],
        subject: `🎉 Congratulations on Crushing Day ${congratsDay} of ${congratsProgram}!`
      });
      if (res.success) {
        setCongratsStatus(`Congrats email successfully dispatched via ${res.provider}! (Message ID: ${res.id || "ok"})`);
      } else {
        setCongratsStatus(`Dispatch result: ${res.error || "Email logged or queued."}`);
      }
    } catch (err: any) {
      setCongratsStatus(`Failed to send email: ${err.message || String(err)}`);
    } finally {
      setCongratsLoading(false);
    }
  };

  const handleFileUpload = async (exerciseId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = "";

    if (file.size > 20 * 1024 * 1024) {
      setMediaFeedback("File size exceeds 20MB limit. Please upload a compressed GIF, image, or video.");
      return;
    }

    setMediaFeedback(null);
    setUploadingId(exerciseId);
    const isVideo = file.type.startsWith("video/");

    try {
      const finalCloudUrl = await uploadMediaToCloud(file, exerciseId, isVideo ? "video" : "image");
      const dupMatch = findExistingExerciseByGif(exercises, finalCloudUrl, exerciseId);
      if (dupMatch) {
        setMediaFeedback(formatWorkoutExistsError(dupMatch));
        return;
      }
      await saveExerciseMediaToDatabase(exerciseId, finalCloudUrl, isVideo ? "video" : "image");
      await uploadExerciseMedia(exerciseId, finalCloudUrl, isVideo ? "video" : "image");
      AssetManifestService.recordUploadedAssetSignature(exerciseId, finalCloudUrl, isVideo ? "video" : "image");
      
      setMediaUpdateSuccess(exerciseId);
      setTimeout(() => setMediaUpdateSuccess(null), 3500);
    } catch (err: any) {
      console.error("Failed to upload media:", err);
      setMediaFeedback(err?.message || "Failed to update media. Please try again.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleUrlSubmit = async (exerciseId: string) => {
    const rawUrl = urlInputs[exerciseId]?.trim();
    if (!rawUrl) return;

    const dupMatch = findExistingExerciseByGif(exercises, rawUrl, exerciseId);
    if (dupMatch) {
      setMediaFeedback(formatWorkoutExistsError(dupMatch));
      return;
    }

    setUploadingId(exerciseId);
    const isVideo = rawUrl.toLowerCase().endsWith(".mp4") || rawUrl.toLowerCase().endsWith(".webm");

    try {
      setMediaFeedback(null);
      await saveExerciseMediaToDatabase(exerciseId, rawUrl, isVideo ? "video" : "image");
      await uploadExerciseMedia(exerciseId, rawUrl, isVideo ? "video" : "image");
      AssetManifestService.recordUploadedAssetSignature(exerciseId, rawUrl, isVideo ? "video" : "image");
      setMediaUpdateSuccess(exerciseId);
      setTimeout(() => setMediaUpdateSuccess(null), 3500);
      setUrlInputs(prev => ({ ...prev, [exerciseId]: "" }));
    } catch (err: any) {
      console.error("Failed to set media URL:", err);
      setMediaFeedback(err?.message || "Failed to set media URL.");
    } finally {
      setUploadingId(null);
    }
  };

  const handleSaveFormInstructions = async (exerciseId: string) => {
    const targetEx = exercises.find((ex) => ex.id === exerciseId);
    const rawValue =
      formInstructionDrafts[exerciseId] !== undefined
        ? formInstructionDrafts[exerciseId]
        : (targetEx?.formInstructions || "");
    const sanitized = sanitizeFormInstructions(rawValue);

    setSavingInstructionId(exerciseId);
    setMediaFeedback(null);
    try {
      const ok = await editExercise(exerciseId, { formInstructions: sanitized });
      if (!ok) {
        setMediaFeedback("Saved locally, but Cloud Firestore did not confirm instruction update. Please verify connection or retry.");
      } else {
        setFormInstructionDrafts((prev) => ({ ...prev, [exerciseId]: sanitized }));
        setSavedInstructionId(exerciseId);
        setTimeout(() => {
          setSavedInstructionId((curr) => (curr === exerciseId ? null : curr));
        }, 3500);
      }
    } catch (err: any) {
      setMediaFeedback(err?.message || "Failed to save exercise form instructions.");
    } finally {
      setSavingInstructionId(null);
    }
  };

  const handleResetMedia = async (exerciseId: string) => {
    if (confirmResetMediaId !== exerciseId) {
      setConfirmResetMediaId(exerciseId);
      return;
    }
    setConfirmResetMediaId(null);
    setUploadingId(exerciseId);
    try {
      await uploadExerciseMedia(exerciseId, null);
      AssetManifestService.clearManifestCache(exerciseId);
      setMediaUpdateSuccess(exerciseId);
      setTimeout(() => setMediaUpdateSuccess(null), 3500);
    } catch (err) {
      console.error("Failed to reset exercise media:", err);
      setMediaFeedback("Failed to reset exercise media.");
    } finally {
      setUploadingId(null);
    }
  };

  const toggleMediaSelection = (exerciseId: string) => {
    setConfirmBulkDeleteMedia(false);
    setSelectedMediaIds((prev) =>
      prev.includes(exerciseId) ? prev.filter((id) => id !== exerciseId) : [...prev, exerciseId]
    );
  };

  const handleBulkDeleteMedia = async () => {
    if (selectedMediaIds.length === 0) return;
    if (!confirmBulkDeleteMedia) {
      setConfirmBulkDeleteMedia(true);
      return;
    }
    setConfirmBulkDeleteMedia(false);
    setIsBulkDeletingMedia(true);
    setMediaFeedback(null);
    try {
      const result = await bulkDeleteExerciseMedia(selectedMediaIds);
      setSelectedMediaIds([]);
      setMediaFeedback(`Cleared custom GIF media on ${result.clearedCount} selected workout${result.clearedCount === 1 ? "" : "s"} & synced Cloud Firestore.`);
    } catch (err: any) {
      console.error("Failed bulk GIF delete:", err);
      setMediaFeedback(err?.message || "Failed to delete selected GIFs. Please try again.");
    } finally {
      setIsBulkDeletingMedia(false);
    }
  };

  const handlePurgeImportedStorage = async () => {
    setIsPurgingImported(true);
    setMediaFeedback(null);
    try {
      const res = await purgeImportedExercises();
      if (res.success) {
        setMediaFeedback(
          `Storage cleaned! Preserved ${res.preservedCustomCount} custom_ex_ exercises. Removed ${res.removedOverrides} imported overrides, ${res.deletedFirestoreDocs} Firestore docs, and ${res.deletedStorageFiles} unused GIF files.`
        );
      } else {
        setMediaFeedback(res.error || "Storage cleanup could not complete.");
      }
    } catch (err: any) {
      setMediaFeedback(err?.message || "Failed to clean imported storage.");
    } finally {
      setIsPurgingImported(false);
    }
  };

  const handleManualEnroll = async () => {
    if (!enrollUserUid) {
      setEnrollStatus("Please select an athlete to enroll.");
      return;
    }
    setEnrollLoading(true);
    setEnrollStatus("");

    const initialProgress = {
      userId: enrollUserUid,
      challengeId: enrollChallengeId,
      currentDay: enrollDayNum,
      onboarding: {
        age: 28,
        gender: "Male",
        height: 175,
        currentWeight: 80,
        goalWeight: 75,
        fitnessGoal: "Build Muscle & Lose Fat (Manual Override)",
        fitnessLevel: enrollFitnessLevel,
        gymOrHome: enrollGymOrHome,
        availableEquipment: enrollGymOrHome === "Gym" ? "Full Gym" : "Home Minimal",
        trainingDays: 5,
        preferredWorkoutTime: "Morning",
        injuries: "None (Bypassed)",
        medicalRestrictions: "None (Bypassed)"
      },
      completedDays: Array.from({ length: Math.max(0, enrollDayNum - 1) }, (_, i) => i + 1),
      workoutHistory: Array.from({ length: Math.max(0, enrollDayNum - 1) }, (_, i) => ({
        dayNum: i + 1,
        date: addDaysToLocalDateKey(getLocalDateKey(Date.now()), -(enrollDayNum - 1 - i)),
        durationMinutes: 45,
        caloriesBurned: 350
      })),
      bodyMeasurements: [],
      personalRecords: [],
      streaks: {
        currentStreak: Math.min(7, enrollDayNum - 1),
        longestStreak: Math.max(7, enrollDayNum - 1)
      },
      achievements: enrollDayNum > 1 ? ["first_workout"] : [],
      notificationsSettings: {
        workoutTime: true,
        hydration: true,
        recovery: true,
        stretching: true,
        restDay: true,
        weeklyProgress: true,
        monthlyReport: true
      },
      updatedAt: new Date().toISOString(),
      assignedCoach: enrollCoach
    };

    try {
      const targetDocRef = doc(db, "user_premium_challenges", enrollUserUid);
      await safeFirestoreSetDoc(targetDocRef, initialProgress);
      localStorage.setItem(`premium_90_day_challenge_${enrollUserUid}`, JSON.stringify(initialProgress));
      setEnrollStatus("Successfully enrolled athlete and initialized progressive overload splits!");
    } catch (err: any) {
      console.warn("Firestore enroll failed. Backing up to localStorage:", err);
      localStorage.setItem(`premium_90_day_challenge_${enrollUserUid}`, JSON.stringify(initialProgress));
      setEnrollStatus("Saved to local session database!");
    } finally {
      setEnrollLoading(false);
    }
  };

  const [paystackStatus, setPaystackStatus] = useState<any>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const fetchPaystackStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/payments/status");
      const data = await res.json();
      if (data.success) {
        setPaystackStatus(data);
      }
    } catch (err) {
      console.warn("Failed to fetch Paystack status:", err);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    if (user && (user.role === "admin" || isEmailAdmin(user.email))) {
      fetchPaystackStatus();
    }
  }, [user]);

  const copyToClipboard = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const filteredExercises = useMemo(() => {
    const seenIds = new Set<string>();
    const seenNameGif = new Set<string>();
    const q = deferredExerciseQuery.toLowerCase();
    return exercises.filter(e => {
      if (!e || seenIds.has(e.id)) return false;
      const cleanName = (e.name || "").toLowerCase().trim();
      const normGif = normalizeGifUrlForComparison(e.customMediaUrl || e.gifUrl || e.imageUrl);
      const nameGifKey = `${cleanName}::${normGif}`;
      if (seenNameGif.has(nameGifKey)) return false;
      seenIds.add(e.id);
      seenNameGif.add(nameGifKey);
      return (
        e.name.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q)
      );
    });
  }, [exercises, deferredExerciseQuery]);

  // Strict Admin Safeguard (must remain below all React hooks)
  const isAdminUser = user && (
    user.role === "admin" || 
    isEmailAdmin(user.email)
  );

  if (!isAdminUser) {
    return (
      <div className="max-w-md mx-auto py-16 text-center px-4">
        <div className="p-8 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white shadow-xl space-y-4">
          <div className="h-12 w-12 bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30 rounded-full flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-extrabold uppercase tracking-wider font-mono text-[#E53935]">Access Restricted</h4>
          <p className="text-xs text-[#525252] dark:text-neutral-300 leading-relaxed">
            This module represents the primary administrative dashboard, accessible strictly to verified administrators (<code className="bg-[#F7F7F7] dark:bg-[#18181D] px-1.5 py-0.5 rounded font-bold text-amber-700 dark:text-[#F4D06F] border border-[#D4D4D4] dark:border-neutral-800">alexfitnesshub@gmail.com</code>).
          </p>
        </div>
      </div>
    );
  }

  // Aggregate stats
  const totalUsers = allSystemUsers.length;
  const premiumCount = allSystemUsers.filter(u => u.subscriptionStatus === "premium").length;
  const totalCustomMedia = exercises.filter(e => !!e.customMediaUrl).length;
  const remainingGifsToUpload = Math.max(0, exercises.length - totalCustomMedia);
  const mediaCoveragePercent = exercises.length > 0 ? Math.round((totalCustomMedia / exercises.length) * 100) : 0;

  const categoriesList = Array.from(new Set(exercises.map(e => e.category))).filter(Boolean);

  const qMediaLower = deferredMediaSearch.toLowerCase();
  const filteredMediaExercises = exercises.filter(e => {
    const matchesSearch = !qMediaLower ||
                          e.name.toLowerCase().includes(qMediaLower) || 
                          e.id.toLowerCase().includes(qMediaLower) ||
                          e.category.toLowerCase().includes(qMediaLower);
    
    const matchesCategory = mediaCategoryFilter === "all" || e.category.toLowerCase() === mediaCategoryFilter.toLowerCase();
    
    const matchesStatus = mediaStatusFilter === "all" ? true :
                          mediaStatusFilter === "custom" ? !!e.customMediaUrl :
                          !e.customMediaUrl;
    
    return matchesSearch && matchesCategory && matchesStatus;
  });
  const visibleMediaExercises = filteredMediaExercises.slice(0, visibleMediaCount);

  const filteredUsers = allSystemUsers.filter(u => 
    u.displayName?.toLowerCase().includes(userQuery.toLowerCase()) ||
    u.email?.toLowerCase().includes(userQuery.toLowerCase())
  );

  const navigationTabs = [
    { id: "overview" as const, label: "Overview", icon: LayoutDashboard, badge: "Control Center" },
    { id: "programs" as const, label: "Programs & Images", icon: Trophy, badge: "Challenges Hub" },
    { id: "ai-rules" as const, label: "AI Rules & Review", icon: Sparkles, badge: "AI" },
    { id: "moderation" as const, label: "Moderation", icon: AlertTriangle, badge: "Reports" },
    { id: "data-safety" as const, label: "Data Safety", icon: ShieldCheck, badge: "Restore" },
    { id: "workouts" as const, label: "Workouts & Catalog", icon: Dumbbell, badge: `${exercises.length}` },
    { id: "media" as const, label: "Media & GIFs Hub", icon: Video, badge: `${mediaCoveragePercent}%` },
    { id: "cardio" as const, label: "Cardio & GPS Hub", icon: Footprints, badge: "GPS" },
    { id: "strength" as const, label: "Strength Rankings", icon: Trophy, badge: "PRs" },
    { id: "nutrition-catalog" as const, label: "Recipes & Meals", icon: ChefHat, badge: "Nutrition" },
    { id: "timer-settings" as const, label: "Timer & Rest", icon: Timer, badge: "Auto-Rest" },
    { id: "directory" as const, label: "Athletes Directory", icon: Users, badge: `${totalUsers}` },
    { id: "store" as const, label: "Store & Merch", icon: ShoppingBag },
    { id: "printable-pdfs" as const, label: "Printable PDFs", icon: FileText },
    { id: "testimonials" as const, label: "Reviews & Popups", icon: MessageSquareQuote, badge: "Live Hub" },
    { id: "notifications" as const, label: "Notifications", icon: Bell, badge: "Push" },
    { id: "paystack" as const, label: "Paystack Gateway", icon: CreditCard, badge: paystackStatus?.isLive ? "Live" : "Active" },
  ];

  return (
    <div id="admin_dashboard_root" className="w-full min-h-screen bg-[#F7F7F7] dark:bg-[#000000] text-[#171717] dark:text-white flex flex-col md:flex-row overflow-x-hidden">
      
      {/* =========================================================================
          DESKTOP FIXED/STABLE SIDEBAR (COLLAPSIBLE)
          ========================================================================= */}
      <aside 
        className={`hidden md:flex flex-col bg-white dark:bg-[#0B0B0F] border-r border-[#E5E5E5] dark:border-neutral-800 transition-all duration-300 z-30 shrink-0 sticky top-0 h-screen overflow-y-auto ${
          isSidebarCollapsed ? "w-20" : "w-64"
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 sm:p-5 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="h-10 w-10 rounded-2xl bg-[#E53935] text-white flex items-center justify-center font-black shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            {!isSidebarCollapsed && (
              <div className="min-w-0">
                <h2 className="font-black text-sm text-[#171717] dark:text-white tracking-tight truncate font-sans">
                  AlexFitnessHub
                </h2>
                <span className="text-[10px] font-mono font-bold uppercase text-amber-800 dark:text-[#F4D06F] bg-amber-100 dark:bg-[#D4AF37]/15 px-1.5 py-0.5 rounded border border-amber-300 dark:border-[#D4AF37]/30">
                  Admin Control Desk
                </span>
              </div>
            )}
          </div>

          <button
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] transition cursor-pointer flex items-center justify-center"
            title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Items List */}
        <nav className="p-3 space-y-1.5 flex-1">
          {navigationTabs.map((item) => {
            const Icon = item.icon;
            const isActive = activeAdminTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => setActiveAdminTab(item.id)}
                className={`w-full min-h-[42px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-left group ${
                  isActive
                    ? "bg-[#E53935] text-white shadow-xs"
                    : "text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
                } ${isSidebarCollapsed ? "justify-center px-2" : ""}`}
                title={item.label}
              >
                <Icon className={`w-4 h-4 shrink-0 transition-colors ${
                  isActive ? "text-white" : "text-[#737373] dark:text-neutral-500 group-hover:text-amber-600 dark:group-hover:text-[#F4D06F]"
                }`} />
                
                {!isSidebarCollapsed && (
                  <span className="flex-1 truncate tracking-tight">{item.label}</span>
                )}

                {!isSidebarCollapsed && item.badge && (
                  <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded-md font-bold shrink-0 ${
                    isActive 
                      ? "bg-black/25 text-white" 
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-400 border border-[#D4D4D4] dark:border-neutral-800 group-hover:text-[#171717] dark:group-hover:text-white"
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer Status Card */}
        <div className="p-3 border-t border-[#E5E5E5] dark:border-neutral-800">
          {!isSidebarCollapsed ? (
            <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5 text-[10px]">
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-mono font-bold">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                Live Gateway Active
              </div>
              <p className="text-[#525252] dark:text-neutral-400 truncate font-mono text-[9px]">{user?.email || "alexfitnesshub@gmail.com"}</p>
            </div>
          ) : (
            <div className="flex justify-center" title="Live Gateway Active">
              <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            </div>
          )}
        </div>
      </aside>

      {/* =========================================================================
          MOBILE SLIDE-OVER DRAWER
          ========================================================================= */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-[70] md:hidden flex">
          <div 
            className="fixed inset-0 bg-black/75 backdrop-blur-md transition-opacity"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-white dark:bg-[#0B0B0F] border-r border-[#E5E5E5] dark:border-neutral-800 h-full shadow-2xl flex flex-col z-[70]">
            <div className="p-4 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#E53935]" />
                <span className="font-black text-sm text-[#171717] dark:text-white">Admin Control</span>
              </div>
              <button
                onClick={() => setMobileSidebarOpen(false)}
                className="min-h-[40px] min-w-[40px] p-1.5 rounded-xl text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] flex items-center justify-center cursor-pointer"
                aria-label="Close admin menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="p-3 space-y-1.5 flex-1 overflow-y-auto">
              {navigationTabs.map((item) => {
                const Icon = item.icon;
                const isActive = activeAdminTab === item.id;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveAdminTab(item.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all text-left cursor-pointer ${
                      isActive ? "bg-[#E53935] text-white shadow-xs" : "text-[#525252] dark:text-neutral-400 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] hover:text-[#171717] dark:hover:text-white"
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-white" : "text-[#737373] dark:text-neutral-500"}`} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge && (
                      <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${isActive ? "bg-black/25 text-white" : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-400 border border-[#E5E5E5] dark:border-neutral-800"}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* =========================================================================
          MAIN CONTENT AREA (WITH TOP NAVIGATION HEADER)
          ========================================================================= */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        
        {/* TOP BAR HEADER */}
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0B0B0F]/95 backdrop-blur-md border-b border-[#E5E5E5] dark:border-neutral-800 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px] p-2 rounded-xl text-[#171717] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Open admin navigation drawer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#737373] dark:text-neutral-400 truncate">
                <span>Admin Operations</span>
                <span>/</span>
                <span className="text-amber-700 dark:text-[#F4D06F] capitalize truncate">
                  {navigationTabs.find(t => t.id === activeAdminTab)?.label}
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-black text-[#171717] dark:text-white tracking-tight truncate">
                {navigationTabs.find(t => t.id === activeAdminTab)?.label} Desk
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent("fit-navigate-view", { detail: "home" }));
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Return to Public Hub & Workouts"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-600 dark:text-[#F4D06F]" />
              <span className="hidden sm:inline">Public Hub</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 px-3 py-2 bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl text-xs font-mono">
              <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <span className="text-[#171717] dark:text-neutral-200 font-bold truncate max-w-[200px]">{user?.email || "alexfitnesshub@gmail.com"}</span>
            </div>

            <button
              onClick={fetchPaystackStatus}
              disabled={loadingStatus}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Refresh telemetry and gateway"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin text-[#E53935]" : ""}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
          </div>
        </header>

        {/* RESPONSIVE MAIN BODY */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1600px] w-full mx-auto">
          {needsAdminAuthRecovery && (
            <div className="rounded-2xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/35 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">
                    {!liveAuthUid
                      ? "Firebase Auth session expired — reconnect before uploading workouts or editing challenges."
                      : "Verify your admin email or sign in with Google to authorize Firestore & Storage writes."}
                  </p>
                  {authRecoveryFeedback && (
                    <p className="text-[11px] font-medium opacity-90">{authRecoveryFeedback}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!liveAuthUid ? (
                  <button
                    type="button"
                    disabled={authRecoveryBusy}
                    onClick={() => void loginWithGoogle().catch((e) => setAuthRecoveryFeedback(e?.message || "Google sign-in failed."))}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    Sign In with Google
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={authRecoveryBusy}
                      onClick={() => void handleSendAdminVerificationEmail()}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      Send Verification Email
                    </button>
                    <button
                      type="button"
                      disabled={authRecoveryBusy}
                      onClick={() => void handleRefreshAdminAuthSession()}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white cursor-pointer disabled:opacity-60"
                    >
                      Refresh Status
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Live Build & Overrides Sync Status Line */}
          <div className="rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-mono text-[#525252] dark:text-neutral-400 shadow-2xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span>Build ID: <strong className="text-[#171717] dark:text-white">{(window as any).__APP_BUILD_ID__ || "dev"}</strong></span>
                <span className="text-[#D4D4D4] dark:text-neutral-700">•</span>
                <span>Schedule Source: <strong className="text-[#171717] dark:text-white capitalize">{syncStatus.source}</strong></span>
                <span className="text-[#D4D4D4] dark:text-neutral-700">•</span>
                <span>Updated: <strong className="text-[#171717] dark:text-white">{syncStatus.updatedAt ? new Date(syncStatus.updatedAt).toLocaleTimeString() : "Bundled Default"}</strong></span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5" title={syncStatus.errorMessage || undefined}>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      syncStatus.state === "quota"
                        ? "bg-amber-500 dark:bg-amber-400 animate-pulse"
                        : syncStatus.state === "error"
                        ? "bg-red-500 dark:bg-red-400 animate-pulse"
                        : "bg-emerald-500 dark:bg-emerald-400"
                    }`}
                  />
                  <span>
                    Sync State:{" "}
                    <strong
                      className={
                        syncStatus.state === "quota"
                          ? "text-amber-700 dark:text-amber-300 font-bold"
                          : syncStatus.state === "error"
                          ? "text-red-700 dark:text-red-400 font-bold"
                          : "text-emerald-700 dark:text-emerald-400 font-bold"
                      }
                    >
                      {syncStatus.state === "quota"
                        ? `Quota reached — ${syncStatus.errorCollection || "unknown"} (${syncStatus.errorAt ? new Date(syncStatus.errorAt).toLocaleTimeString() : "now"})`
                        : syncStatus.state === "error"
                        ? `Error (${syncStatus.errorCode || "unknown"}) — ${syncStatus.errorCollection || "unknown"} (${syncStatus.errorAt ? new Date(syncStatus.errorAt).toLocaleTimeString() : "now"})`
                        : "Healthy"}
                    </strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setUsagePanelOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[#E5E5E5] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-800 transition cursor-pointer"
                >
                  <ChevronRight className={`w-3 h-3 transition-transform ${usagePanelOpen ? "rotate-90" : ""}`} />
                  <span>Firestore usage (this session): {fsDiag.totalReads}R / {fsDiag.totalWrites}W / {fsDiag.totalActiveListeners}L</span>
                </button>
              </div>
            </div>

            {syncStatus.state !== "healthy" && syncStatus.errorMessage && (
              <div className="px-3.5 py-1.5 border-t border-[#E5E5E5] dark:border-neutral-800 bg-amber-50/70 dark:bg-amber-950/20 text-amber-800 dark:text-amber-200 break-words">
                Last error detail: {syncStatus.errorMessage}
              </div>
            )}

            {usagePanelOpen && (
              <div className="px-3.5 py-3 border-t border-[#E5E5E5] dark:border-neutral-800 bg-[#FAFAFA] dark:bg-[#0E0E12] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <span>Reads: <strong className="text-[#171717] dark:text-white">{fsDiag.totalReads.toLocaleString()}</strong></span>
                    <span>Writes: <strong className="text-[#171717] dark:text-white">{fsDiag.totalWrites.toLocaleString()}</strong></span>
                    <span>Active listeners: <strong className="text-[#171717] dark:text-white">{fsDiag.totalActiveListeners}</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => resetFirestoreUsageCounters()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset counters</span>
                  </button>
                </div>

                {fsDiag.byCollection.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-white dark:bg-[#141419] text-[#525252] dark:text-neutral-400">
                        <tr>
                          <th className="px-2.5 py-1.5 font-semibold">Collection</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">Reads</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">Writes</th>
                          <th className="px-2.5 py-1.5 font-semibold text-right">Listeners</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                        {fsDiag.byCollection.map((row) => (
                          <tr key={row.collection} className="bg-white/60 dark:bg-[#121216]">
                            <td className="px-2.5 py-1 text-[#171717] dark:text-neutral-200">{row.collection}</td>
                            <td className="px-2.5 py-1 text-right tabular-nums">{row.reads.toLocaleString()}</td>
                            <td className="px-2.5 py-1 text-right tabular-nums">{row.writes.toLocaleString()}</td>
                            <td className="px-2.5 py-1 text-right tabular-nums">{row.activeListeners}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[#737373] dark:text-neutral-500">No Firestore reads or writes recorded in this browser session yet.</p>
                )}

                <p className="font-sans text-[11px] leading-relaxed text-[#525252] dark:text-neutral-400">
                  Spark (free) plan daily limits: <strong>50,000 reads</strong>, <strong>40,000 writes</strong>, and <strong>50,000 real-time update units</strong> per day. Counters reset at <strong>midnight Pacific Time</strong>. If you hit daily quota regularly, upgrade to the Blaze (pay-as-you-go) plan in Firebase Console to avoid daily lockouts.
                </p>
              </div>
            )}
          </div>

          {/* VIEW: OVERVIEW CONTROL DESK */}
          {activeAdminTab === "overview" && (
            <AdminOverviewTab
              exercises={exercises}
              allSystemUsers={allSystemUsers}
              allChallenges={allChallenges}
              paystackStatus={paystackStatus}
              onNavigateTab={(tab, filterProgram) => {
                setActiveAdminTab(tab);
              }}
              onRefreshGateway={fetchPaystackStatus}
            />
          )}

          {/* VIEW: PRINTABLE PDFS MANAGER */}
          {activeAdminTab === "printable-pdfs" && (
            <div className="space-y-6 animate-fade-in">
              <AdminPdfManager />
            </div>
          )}

          {/* VIEW: CUSTOMER REVIEWS & POPUP TESTIMONIALS */}
          {activeAdminTab === "testimonials" && (
            <div className="space-y-6 animate-fade-in">
              <TestimonialAdminManager />
            </div>
          )}

      {/* VIEW 0: STORE & FITNESS WEAR MANAGEMENT */}
      {activeAdminTab === "store" && (
        <div className="space-y-6 animate-fade-in">
          <AdminStoreManager />
        </div>
      )}

      {/* VIEW: PROGRAMS & CHALLENGES HUB MANAGER */}
      {activeAdminTab === "programs" && (
        <div className="space-y-6 animate-fade-in">
          <AdminProgramManager onEditSchedule={() => setActiveAdminTab("workouts")} />
        </div>
      )}

      {/* VIEW: AI WORKOUT RULES & COACH APPROVAL QUEUE */}
      {activeAdminTab === "ai-rules" && (
        <div className="space-y-6 animate-fade-in">
          <AdminAiWorkoutRulesPanel />
        </div>
      )}

      {/* VIEW: COMMUNITY MODERATION REPORTS */}
      {activeAdminTab === "moderation" && (
        <div className="space-y-6 animate-fade-in">
          <AdminModerationPanel />
        </div>
      )}

      {/* VIEW: ADMIN DATA SAFETY & RESTORE */}
      {activeAdminTab === "data-safety" && (
        <div className="space-y-6 animate-fade-in">
          <AdminDataSafetyPanel />
        </div>
      )}

      {/* VIEW: RECIPES & DAILY MEALS MANAGER */}
      {activeAdminTab === "nutrition-catalog" && (
        <div className="space-y-6 animate-fade-in">
          <AdminNutritionCatalogManager />
        </div>
      )}

      {/* VIEW 1: WORKOUTS MANAGER */}
      {activeAdminTab === "workouts" && (
        <div className="space-y-6 animate-fade-in">
          <AdminWorkoutEditor />
        </div>
      )}

      {/* VIEW 3: WORKOUTS GIF & VIDEO MEDIA MANAGER */}
      {activeAdminTab === "media" && (
        <div className="space-y-6 animate-fade-in">
          
          {/* Secure Drag & Drop Asset Manager for Admin */}
          <AdminAssetManager />
          
          {/* Overview & Instructions Header */}
          <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Upload className="w-5 h-5 text-[#E53935]" />
                  Global Workout Image & GIF Demonstrator
                </h3>
                <p className="text-xs text-[#525252] dark:text-neutral-400 mt-1 leading-relaxed max-w-2xl font-medium">
                  Upload an animated GIF, MP4 video, or image for any workout. Files are permanently synced to Firebase Storage & Cloud Firestore and survive container resets.
                </p>
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 p-3 rounded-2xl text-xs font-bold flex items-center gap-2 shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Cloud Firestore Sync Active</span>
              </div>
            </div>

            {mediaFeedback && (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span>{mediaFeedback}</span>
                <button
                  type="button"
                  onClick={() => setMediaFeedback(null)}
                  className="text-red-700 dark:text-red-400 hover:text-red-900 dark:hover:text-white font-bold px-2 py-1 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Exact GIF Count Progress Bar & Quick Status Pills */}
            <div className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold uppercase font-mono text-[#525252] dark:text-neutral-300">GIF Catalog Coverage:</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full">
                    {totalCustomMedia} / {exercises.length} Workouts ({mediaCoveragePercent}%)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold uppercase font-mono text-amber-700 dark:text-[#F4D06F]">Pending Uploads:</span>
                  <span className="font-black text-amber-800 dark:text-[#F4D06F] bg-amber-100 dark:bg-[#D4AF37]/15 border border-amber-300 dark:border-[#D4AF37]/30 px-2.5 py-0.5 rounded-full font-mono text-xs shadow-xs">
                    {remainingGifsToUpload} GIFs to upload
                  </span>
                </div>
              </div>

              {/* Visual Progress Bar */}
              <div className="w-full bg-[#E5E5E5] dark:bg-[#0B0B0F] h-2.5 rounded-full overflow-hidden border border-[#D4D4D4] dark:border-neutral-800">
                <div 
                  className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-500" 
                  style={{ width: `${mediaCoveragePercent}%` }}
                />
              </div>

              {/* Quick Status Filter Pills */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => setMediaStatusFilter("all")}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    mediaStatusFilter === "all"
                      ? "bg-[#E53935] text-white shadow-xs"
                      : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-300 border border-[#D4D4D4] dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  All Catalog ({exercises.length})
                </button>

                <button
                  onClick={() => setMediaStatusFilter("custom")}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    mediaStatusFilter === "custom"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-emerald-50 dark:bg-[#121216] text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/40"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Uploaded GIFs ({totalCustomMedia})
                </button>

                <button
                  onClick={() => setMediaStatusFilter("default")}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    mediaStatusFilter === "default"
                      ? "bg-amber-600 text-white shadow-xs ring-2 ring-amber-500/30"
                      : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-950/60 font-extrabold"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Missing GIFs / Needs Upload ({remainingGifsToUpload})
                </button>

                <button
                  type="button"
                  disabled={isPurgingImported}
                  onClick={handlePurgeImportedStorage}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#171717] dark:text-white disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isPurgingImported ? "animate-spin" : ""}`} />
                  {isPurgingImported ? "Cleaning Storage..." : "Clean Imported GIFs & Storage"}
                </button>

                <button
                  type="button"
                  onClick={() => setMediaViewMode((m) => (m === "check-grid" ? "cards" : "check-grid"))}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer ${
                    mediaViewMode === "check-grid"
                      ? "bg-[#171717] dark:bg-white text-white dark:text-black shadow-xs"
                      : "bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#171717] dark:text-white"
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {mediaViewMode === "check-grid" ? "Full Cards View" : "GIF Check Grid"}
                </button>
              </div>
            </div>

            {/* Filter controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="relative">
                <Search className="w-4 h-4 text-[#737373] dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search workouts by name or ID..."
                  value={mediaSearch}
                  onChange={(e) => setMediaSearch(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                />
              </div>

              <div>
                <select
                  value={mediaCategoryFilter}
                  onChange={(e) => setMediaCategoryFilter(e.target.value)}
                  className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                >
                  <option value="all" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">All Target Muscles ({exercises.length})</option>
                  {categoriesList.map(cat => (
                    <option key={cat} value={cat} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">{cat}</option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={mediaStatusFilter}
                  onChange={(e) => setMediaStatusFilter(e.target.value as any)}
                  className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                >
                  <option value="all" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">All Exercises ({exercises.length})</option>
                  <option value="custom" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Custom Media Uploaded ({totalCustomMedia})</option>
                  <option value="default" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Needs Custom GIF Upload ({remainingGifsToUpload})</option>
                </select>
              </div>
            </div>

            {/* Bulk Multi-GIF Selection & Deletion Toolbar */}
            <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-neutral-200 flex items-center gap-1.5 mr-1">
                  <CheckSquare className="w-4 h-4 text-[#E53935]" />
                  Bulk GIF Controls:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmBulkDeleteMedia(false);
                    setSelectedMediaIds(filteredMediaExercises.map((e) => e.id));
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121216] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[11px] font-bold text-[#171717] dark:text-neutral-200 cursor-pointer transition"
                >
                  Select All Visible ({filteredMediaExercises.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmBulkDeleteMedia(false);
                    setSelectedMediaIds(filteredMediaExercises.filter((e) => Boolean(e.customMediaUrl)).map((e) => e.id));
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-[#121216] hover:bg-rose-100 dark:hover:bg-rose-950/50 border border-rose-300 dark:border-rose-500/30 text-[11px] font-bold text-rose-700 dark:text-rose-300 cursor-pointer transition"
                >
                  Select Uploaded GIFs ({filteredMediaExercises.filter((e) => Boolean(e.customMediaUrl)).length})
                </button>
                {selectedMediaIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmBulkDeleteMedia(false);
                      setSelectedMediaIds([]);
                    }}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121216] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[11px] font-bold text-[#525252] dark:text-neutral-400 cursor-pointer transition"
                  >
                    Deselect ({selectedMediaIds.length})
                  </button>
                )}
              </div>

              {selectedMediaIds.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  {confirmBulkDeleteMedia ? (
                    <div className="flex items-center gap-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/30 px-3 py-1.5 rounded-xl flex-wrap">
                      <span className="text-[11px] font-extrabold text-rose-700 dark:text-rose-300">
                        Delete GIFs on {selectedMediaIds.length} workout{selectedMediaIds.length === 1 ? "" : "s"}?
                      </span>
                      <button
                        type="button"
                        disabled={isBulkDeletingMedia}
                        onClick={handleBulkDeleteMedia}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase cursor-pointer"
                      >
                        {isBulkDeletingMedia ? "Deleting..." : "Confirm Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDeleteMedia(false)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 text-[11px] font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBulkDeletingMedia}
                      onClick={handleBulkDeleteMedia}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected GIFs ({selectedMediaIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Exercises Grid (Full Cards vs Compact GIF Check Grid) */}
          {mediaViewMode === "check-grid" ? (
            <AdminGifCheckGrid
              exercises={filteredMediaExercises}
              uploadingId={uploadingId}
              onUploadFile={handleFileUpload}
              onSaveUrl={async (exerciseId, rawUrl) => {
                const dupMatch = findExistingExerciseByGif(exercises, rawUrl, exerciseId);
                if (dupMatch) {
                  throw new Error(formatWorkoutExistsError(dupMatch));
                }
                const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(rawUrl);
                setUploadingId(exerciseId);
                try {
                  await saveExerciseMediaToDatabase(exerciseId, rawUrl, isVideo ? "video" : "image");
                  await uploadExerciseMedia(exerciseId, rawUrl, isVideo ? "video" : "image");
                  AssetManifestService.recordUploadedAssetSignature(exerciseId, rawUrl, isVideo ? "video" : "image");
                  setMediaUpdateSuccess(exerciseId);
                  setTimeout(() => setMediaUpdateSuccess(null), 3500);
                } finally {
                  setUploadingId(null);
                }
              }}
              onEditExercise={async (exerciseId, updates) => {
                const target = exercises.find((ex) => ex.id === exerciseId);
                if (!target) return;
                await editExercise(exerciseId, {
                  ...target,
                  name: updates.name,
                  formInstructions: updates.formInstructions,
                });
              }}
            />
          ) : (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredMediaExercises.length === 0 ? (
              <div className="col-span-full py-12 text-center bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <Dumbbell className="w-8 h-8 text-[#737373] dark:text-neutral-500 mx-auto" />
                <p className="text-sm font-bold text-[#171717] dark:text-white">No matching workouts found.</p>
                <p className="text-xs text-[#525252] dark:text-neutral-400">Try adjusting your search query or filter settings.</p>
              </div>
            ) : (
              visibleMediaExercises.map((exercise) => {
                const isSuccess = mediaUpdateSuccess === exercise.id;
                const isUploading = uploadingId === exercise.id;
                const isBulkSelected = selectedMediaIds.includes(exercise.id);

                return (
                  <div 
                    key={exercise.id} 
                    className={`p-5 bg-white dark:bg-[#121216] rounded-3xl border transition-all duration-200 flex flex-col justify-between shadow-xs ${
                      isSuccess
                        ? "border-emerald-500 ring-2 ring-emerald-500/20"
                        : isBulkSelected
                        ? "border-rose-500 ring-2 ring-rose-500/25 bg-rose-50/40 dark:bg-rose-950/20"
                        : "border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700"
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Workout Title Header + Multi-Select Checkbox */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <label className="mt-0.5 flex items-center cursor-pointer shrink-0" title="Select for bulk GIF deletion">
                            <input
                              type="checkbox"
                              checked={isBulkSelected}
                              onChange={() => toggleMediaSelection(exercise.id)}
                              className="w-4 h-4 rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-[#18181D] text-rose-600 focus:ring-rose-500 cursor-pointer"
                            />
                          </label>
                          <div className="min-w-0">
                            <h4 className="font-extrabold text-sm text-[#171717] dark:text-white leading-snug">{exercise.name}</h4>
                            <span className="inline-block mt-0.5 text-[10px] font-mono font-bold text-[#525252] dark:text-neutral-400 bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded-full border border-[#E5E5E5] dark:border-neutral-800 truncate max-w-full">
                              {exercise.category} • ID: {exercise.id}
                            </span>
                          </div>
                        </div>

                        {exercise.customMediaUrl ? (
                          <span className="text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 shrink-0">
                            Custom GIF/Media
                          </span>
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-[#525252] dark:text-neutral-400 bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded-full border border-[#E5E5E5] dark:border-neutral-800 shrink-0">
                            Default
                          </span>
                        )}
                      </div>

                      {/* Live Media Visual Preview */}
                      <div className="relative h-44 w-full rounded-2xl overflow-hidden bg-[#111] border border-[var(--border)] dark:border-neutral-800 flex items-center justify-center">
                        <UnifiedExerciseMedia 
                          exerciseId={exercise.id} 
                          exerciseName={exercise.name}
                          mediaUrl={exercise.customMediaUrl || exercise.gifUrl || exercise.imageUrl}
                          fitContainer={true}
                          priority={true}
                          className="w-full h-full object-contain" 
                        />

                        {isUploading && (
                          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2 z-20">
                            <RefreshCw className="w-6 h-6 animate-spin text-[#E53935]" />
                            <span className="text-xs font-bold font-mono">Uploading & Updating...</span>
                          </div>
                        )}

                        {isSuccess && (
                          <div className="absolute inset-0 bg-emerald-950/85 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-1 z-20">
                            <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                            <span className="text-xs font-black uppercase tracking-wider">Live Site Broadcasted!</span>
                          </div>
                        )}
                      </div>

                      {/* Controls: File Upload */}
                      <div className="space-y-2 pt-1">
                        <label className="block text-[10px] font-extrabold uppercase font-mono text-[#525252] dark:text-neutral-400">
                          Option A: 1-Click File Upload (GIF, Image, Video)
                        </label>
                        <label className="w-full min-h-[42px] py-2.5 px-3 bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs uppercase rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-xs">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Choose GIF / Video File</span>
                          <input 
                            type="file" 
                            accept="image/gif,image/jpeg,image/png,image/webp,video/mp4,video/webm"
                            onChange={(e) => handleFileUpload(exercise.id, e)}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {/* Controls: URL Input */}
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-[10px] font-extrabold uppercase font-mono text-[#525252] dark:text-neutral-400">
                          Option B: Paste Direct GIF or Video URL
                        </label>
                        <div className="flex gap-1.5">
                          <input 
                            type="text" 
                            placeholder="https://example.com/workout.gif"
                            value={urlInputs[exercise.id] || ""}
                            onChange={(e) => setUrlInputs(prev => ({ ...prev, [exercise.id]: e.target.value }))}
                            className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl font-medium text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                          />
                          <button
                            onClick={() => handleUrlSubmit(exercise.id)}
                            disabled={!urlInputs[exercise.id]?.trim() || isUploading}
                            className="min-h-[38px] px-3 py-1.5 bg-[#171717] dark:bg-[#18181D] hover:bg-neutral-800 border border-[#171717] dark:border-neutral-700 disabled:opacity-40 text-white text-xs font-bold uppercase rounded-xl transition cursor-pointer shrink-0"
                          >
                            Save
                          </button>
                        </div>
                      </div>

                      {/* Admin-Managed Exercise Form & Equipment Instructions */}
                      {(() => {
                        const draftValue =
                          formInstructionDrafts[exercise.id] !== undefined
                            ? formInstructionDrafts[exercise.id]
                            : clampFormInstructionsInput(exercise.formInstructions || "");
                        const isSavingInstr = savingInstructionId === exercise.id;
                        const isSavedInstr = savedInstructionId === exercise.id;
                        const charCount = draftValue.length;
                        return (
                          <div className="space-y-1.5 pt-2.5 border-t border-[#E5E5E5] dark:border-neutral-800">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor={`form-instr-media-${exercise.id}`}
                                className="block text-[10px] font-black uppercase tracking-wide text-[#171717] dark:text-white"
                              >
                                {FORM_INSTRUCTIONS_LABEL}
                              </label>
                              <span
                                className={`text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                                  charCount >= FORM_INSTRUCTIONS_MAX_LENGTH
                                    ? "text-[#E53935]"
                                    : charCount >= 175
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-[#525252] dark:text-neutral-400"
                                }`}
                              >
                                {formatFormInstructionsCounter(draftValue)}
                              </span>
                            </div>
                            <textarea
                              id={`form-instr-media-${exercise.id}`}
                              rows={3}
                              maxLength={FORM_INSTRUCTIONS_MAX_LENGTH}
                              placeholder={FORM_INSTRUCTIONS_PLACEHOLDER}
                              value={draftValue}
                              onChange={(e) => {
                                const clamped = clampFormInstructionsInput(e.target.value);
                                setFormInstructionDrafts((prev) => ({
                                  ...prev,
                                  [exercise.id]: clamped
                                }));
                              }}
                              className="w-full px-3 py-2 text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl font-medium text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E53935] resize-none leading-relaxed"
                            />
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              {isSavedInstr ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  Instructions saved
                                </span>
                              ) : sanitizeFormInstructions(exercise.formInstructions) ? (
                                <span className="text-[10px] font-semibold text-[#525252] dark:text-neutral-400 truncate">
                                  Saved on exercise ID
                                </span>
                              ) : (
                                <span className="text-[10px] text-[#737373] dark:text-neutral-500">
                                  Optional (max 200 chars)
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSaveFormInstructions(exercise.id)}
                                disabled={isSavingInstr}
                                className="min-h-[36px] px-3.5 py-1.5 bg-[#E53935] hover:bg-[#C62828] disabled:opacity-50 text-white text-[11px] font-black uppercase tracking-wider rounded-xl transition cursor-pointer shrink-0 flex items-center gap-1.5 shadow-2xs"
                              >
                                {isSavingInstr ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                <span>{sanitizeFormInstructions(exercise.formInstructions) ? "Update" : "Save"}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Footer: Reset Button */}
                    {exercise.customMediaUrl && (
                      <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 mt-3 flex justify-end items-center gap-2">
                        {confirmResetMediaId === exercise.id ? (
                          <>
                            <span className="text-[10px] font-bold text-[#525252] dark:text-neutral-300">Reset media?</span>
                            <button
                              onClick={() => handleResetMedia(exercise.id)}
                              className="px-2.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setConfirmResetMediaId(null)}
                              className="px-2.5 py-1 rounded bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-300 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleResetMedia(exercise.id)}
                            className="text-[10px] font-mono font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reset to Default
                          </button>
                        )}
                      </div>
                    )}

                  </div>
                );
              })
            )}
          </div>

          {filteredMediaExercises.length > visibleMediaCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleMediaCount((prev) => prev + 24)}
                className="min-h-[42px] px-5 py-2.5 rounded-2xl bg-white dark:bg-[#18181D] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider cursor-pointer transition shadow-xs"
              >
                Load More Media Cards ({filteredMediaExercises.length - visibleMediaCount} remaining)
              </button>
            </div>
          )}
          </>
          )}

        </div>
      )}

      {/* VIEW 4: ATHLETES DIRECTORY & SUBSCRIPTION CONTROLS */}
      {activeAdminTab === "directory" && (
        <div className="space-y-8 animate-fade-in">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT COLUMN: ATHLETE USER ACCOUNTS */}
            <div className="lg:col-span-7 bg-white dark:bg-[#121216] p-5 sm:p-7 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                <div>
                  <h3 className="text-base font-black text-[#171717] dark:text-white tracking-tight uppercase">Active Athlete Accounts</h3>
                  <p className="text-xs text-[#525252] dark:text-neutral-400">Full database control: make premium/free, extend, activate or deactivate accounts.</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={isRefreshingUsers}
                    onClick={async () => {
                      setIsRefreshingUsers(true);
                      try {
                        await refreshAllSystemUsers();
                        setDirectoryFeedback("Synced latest athlete accounts from Firestore.");
                        setTimeout(() => setDirectoryFeedback(null), 3000);
                      } finally {
                        setIsRefreshingUsers(false);
                      }
                    }}
                    className="min-h-[38px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-amber-600 dark:text-[#D4AF37] ${isRefreshingUsers ? "animate-spin" : ""}`} />
                    <span>Refresh</span>
                  </button>
                  <input
                    type="text"
                    placeholder="Filter athletes..."
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    className="min-h-[38px] text-xs p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] max-w-[200px]"
                  />
                </div>
              </div>

              {directoryFeedback && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
                  <span>{directoryFeedback}</span>
                  <button type="button" onClick={() => setDirectoryFeedback(null)} className="text-[10px] uppercase font-black cursor-pointer">Dismiss</button>
                </div>
              )}

              <div className="space-y-2.5 max-h-[32rem] overflow-y-auto pr-1">
                {filteredUsers.length === 0 ? (
                  <p className="text-center py-8 text-xs text-[#525252] dark:text-neutral-400">No matching athlete records identified.</p>
                ) : (
                  filteredUsers.map((userProfile) => {
                    const isUserPremium = userProfile.subscriptionStatus === "premium";
                    const isDeactivated = userProfile.status === "deactivated" || userProfile.status === "blocked" || userProfile.isBlocked === true || userProfile.isActive === false;
                    const isRootAdmin = userProfile.role === "admin" || isEmailAdmin(userProfile.email);
                    const isRowBusy = busyUserUid === userProfile.uid;
                    return (
                      <div key={userProfile.uid} className="p-3.5 border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#D4D4D4] dark:hover:border-neutral-700 transition">
                        <div className="min-w-0 flex-1">
                          <h5 className="text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{userProfile.displayName || "Athlete"}</span>
                            {isRootAdmin && (
                              <span className="text-[8px] font-bold bg-[#E53935]/15 dark:bg-[#E53935]/20 text-[#E53935] border border-[#E53935]/30 px-1.5 py-0.5 rounded uppercase font-mono">ADMIN</span>
                            )}
                            <span className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded uppercase border ${
                              isDeactivated
                                ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
                                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
                            }`}>
                              {isDeactivated ? "DEACTIVATED" : "ACTIVE"}
                            </span>
                          </h5>
                          <span className="text-[10px] text-[#525252] dark:text-neutral-400 font-mono tracking-wide block truncate">{userProfile.email}</span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E5E5E5] dark:border-neutral-800">
                          <span className={`text-[9px] font-mono uppercase font-bold py-0.5 px-2 rounded-md shrink-0 ${
                            isUserPremium 
                              ? "bg-amber-100 dark:bg-[#D4AF37]/15 text-amber-800 dark:text-[#F4D06F] border border-amber-300 dark:border-[#D4AF37]/40" 
                              : "bg-white dark:bg-[#121216] text-[#525252] dark:text-neutral-400 border border-[#D4D4D4] dark:border-neutral-800"
                          }`}>
                            {userProfile.subscriptionStatus || "free"}
                          </span>
                          
                          {/* Only toggle non-root admin accounts */}
                          {!isRootAdmin && (
                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                              {isUserPremium ? (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={async () => {
                                    setBusyUserUid(userProfile.uid);
                                    try {
                                      await adminModifySubscription(userProfile.uid, "make_free");
                                      setDirectoryFeedback(`Set ${userProfile.displayName || userProfile.email} to Free tier.`);
                                      setTimeout(() => setDirectoryFeedback(null), 3000);
                                    } finally {
                                      setBusyUserUid(null);
                                    }
                                  }}
                                  title="Revoke Premium and set user to Free"
                                  className="min-h-[30px] px-2.5 py-1 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-[9px] font-black uppercase rounded-lg border border-amber-300 dark:border-amber-500/30 transition-all cursor-pointer disabled:opacity-50"
                                >
                                  Set Free
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={async () => {
                                    setBusyUserUid(userProfile.uid);
                                    try {
                                      await adminModifySubscription(userProfile.uid, "make_premium");
                                      setDirectoryFeedback(`Upgraded ${userProfile.displayName || userProfile.email} to Premium.`);
                                      setTimeout(() => setDirectoryFeedback(null), 3000);
                                    } finally {
                                      setBusyUserUid(null);
                                    }
                                  }}
                                  title="Grant Premium Access (30 days)"
                                  className="min-h-[30px] px-2.5 py-1 bg-amber-100 dark:bg-[#D4AF37]/20 text-amber-800 dark:text-[#F4D06F] hover:bg-[#D4AF37] hover:text-black text-[9px] font-black uppercase rounded-lg border border-amber-300 dark:border-[#D4AF37]/40 transition-all cursor-pointer disabled:opacity-50"
                                >
                                  Make Premium
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={async () => {
                                  setBusyUserUid(userProfile.uid);
                                  try {
                                    await adminModifySubscription(userProfile.uid, "extend");
                                    setDirectoryFeedback(`Extended ${userProfile.displayName || userProfile.email} (+30 days).`);
                                    setTimeout(() => setDirectoryFeedback(null), 3000);
                                  } finally {
                                    setBusyUserUid(null);
                                  }
                                }}
                                title="Extend subscription (+30 days)"
                                className="min-h-[30px] px-2.5 py-1 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white text-[9px] font-black uppercase rounded-lg border border-blue-200 dark:border-blue-500/30 transition-all cursor-pointer disabled:opacity-50"
                              >
                                +30d
                              </button>
                              {isDeactivated ? (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={async () => {
                                    setBusyUserUid(userProfile.uid);
                                    try {
                                      await adminSetUserAccountStatus(userProfile.uid, "active");
                                      setDirectoryFeedback(`Activated account for ${userProfile.displayName || userProfile.email}.`);
                                      setTimeout(() => setDirectoryFeedback(null), 3000);
                                    } finally {
                                      setBusyUserUid(null);
                                    }
                                  }}
                                  title="Reactivate athlete account"
                                  className="min-h-[30px] px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[9px] font-black uppercase rounded-lg border border-emerald-200 dark:border-emerald-500/30 transition-all cursor-pointer disabled:opacity-50"
                                >
                                  Activate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={async () => {
                                    setBusyUserUid(userProfile.uid);
                                    try {
                                      await adminSetUserAccountStatus(userProfile.uid, "deactivated");
                                      setDirectoryFeedback(`Deactivated account for ${userProfile.displayName || userProfile.email}.`);
                                      setTimeout(() => setDirectoryFeedback(null), 3000);
                                    } finally {
                                      setBusyUserUid(null);
                                    }
                                  }}
                                  title="Deactivate athlete account"
                                  className="min-h-[30px] px-2.5 py-1 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white text-[9px] font-black uppercase rounded-lg border border-rose-200 dark:border-rose-500/30 transition-all cursor-pointer disabled:opacity-50"
                                >
                                  Deactivate
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: ROUTINE LOCK AND RELEASE OVERRIDES */}
            <div className="lg:col-span-5 bg-white dark:bg-[#121216] p-5 sm:p-7 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                <div>
                  <h3 className="text-base font-black text-[#171717] dark:text-white tracking-tight uppercase">Exercise Tier Locks</h3>
                  <p className="text-xs text-[#525252] dark:text-neutral-400">Toggle exercises between Free and Premium.</p>
                </div>
                
                <input
                  type="text"
                  placeholder="Filter exercises..."
                  value={exerciseQuery}
                  onChange={(e) => setExerciseQuery(e.target.value)}
                  className="min-h-[38px] text-xs p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] max-w-[150px]"
                />
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {filteredExercises.slice(0, 60).map((ex) => (
                  <div key={ex.id} className="p-2.5 border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl flex items-center justify-between text-xs hover:border-[#D4D4D4] dark:hover:border-neutral-700 transition">
                    <div className="truncate max-w-[180px]">
                      <h5 className="font-bold text-[#171717] dark:text-white truncate">{ex.name}</h5>
                      <span className="text-[9px] text-[#525252] dark:text-neutral-400 font-mono">{ex.category}</span>
                    </div>

                    <button
                      onClick={() => adminTogglePremium(ex.id)}
                      title={ex.isPremium ? "Click to set standard FREE" : "Click to lock under PREMIUM"}
                      className="min-h-[34px] flex items-center gap-1.5 focus:outline-none cursor-pointer"
                    >
                      {ex.isPremium ? (
                        <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono text-[10px] font-bold">
                          <ToggleRight className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                          Premium
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[#525252] dark:text-neutral-400 font-mono text-[10px]">
                          <ToggleLeft className="w-6 h-6" />
                          Free Tier
                        </span>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* MANUAL CHALLENGE ENROLLMENT & OVERRIDE CARD */}
            <div className="lg:col-span-12 bg-white dark:bg-[#121216] p-5 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-6 shadow-xs text-left">
              <div className="flex items-center gap-3 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                <div className="h-10 w-10 rounded-xl bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] flex items-center justify-center shrink-0 border border-[#E53935]/30">
                  <ShieldCheck className="w-5 h-5 text-[#E53935]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                    Manual 90-Day Challenge Enrollment & Overrides
                  </h3>
                  <p className="text-xs text-[#525252] dark:text-neutral-400 mt-0.5">
                    Directly enroll any athlete into a customized flagship challenge, assign their coach, and initialize custom split days.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                
                {/* Select Athlete */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Target Athlete Profile</label>
                  <select
                    value={enrollUserUid}
                    onChange={(e) => setEnrollUserUid(e.target.value)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">-- Choose Athlete --</option>
                    {allSystemUsers.map((u) => (
                      <option key={u.uid} value={u.uid} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">
                        {u.displayName || u.email} ({u.subscriptionStatus === "premium" ? "Premium" : "Free"})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Choose Challenge */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">90-Day Premium Blueprint</label>
                  <select
                    value={enrollChallengeId}
                    onChange={(e) => setEnrollChallengeId(e.target.value)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    {PREMIUM_CHALLENGES.map((ch) => (
                      <option key={ch.id} value={ch.id} className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">
                        {ch.title} ({ch.category})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Choose Day Offset */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Initial Day Offset (1-90)</label>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={enrollDayNum}
                    onChange={(e) => setEnrollDayNum(Math.max(1, Math.min(90, parseInt(e.target.value) || 1)))}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                {/* Personal Coach */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Assigned Head Coach</label>
                  <select
                    value={enrollCoach}
                    onChange={(e) => setEnrollCoach(e.target.value)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Coach Marcus" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Coach Marcus (Head Coach)</option>
                    <option value="Coach Stephanie" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Coach Stephanie (Physiotherapist)</option>
                    <option value="Coach Sarah" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Coach Sarah (Nutritional Lead)</option>
                    <option value="Coach Alex" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Coach Alex (Strength Specialist)</option>
                    <option value="Coach David" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Coach David (Cardio & Conditioning)</option>
                  </select>
                </div>

                {/* Fitness Level */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Fitness Level</label>
                  <select
                    value={enrollFitnessLevel}
                    onChange={(e) => setEnrollFitnessLevel(e.target.value as any)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Beginner" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Beginner Level</option>
                    <option value="Intermediate" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Intermediate Level</option>
                    <option value="Advanced" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Advanced Level</option>
                  </select>
                </div>

                {/* Location */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Training Facility</label>
                  <select
                    value={enrollGymOrHome}
                    onChange={(e) => setEnrollGymOrHome(e.target.value as any)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Gym" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Commercial Gym Facilities</option>
                    <option value="Home" className="bg-white dark:bg-[#18181D] text-[#171717] dark:text-white">Home Workout Setup</option>
                  </select>
                </div>

              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4">
                <button
                  onClick={handleManualEnroll}
                  disabled={enrollLoading}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-[#E53935] text-white hover:bg-[#C62828] disabled:bg-neutral-300 dark:disabled:bg-neutral-800 disabled:text-neutral-500 font-sans font-extrabold text-xs uppercase rounded-xl shadow-xs transition duration-150 cursor-pointer text-center inline-flex items-center justify-center gap-2"
                >
                  {enrollLoading ? "Enrolling Athlete..." : "Save Athlete Challenge Blueprint"}
                </button>

                {enrollStatus && (
                  <p className={`text-xs font-bold p-3 rounded-xl ${
                    enrollStatus.includes("Successfully") ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30" : "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30"
                  }`}>
                    {enrollStatus}
                  </p>
                )}
              </div>
            </div>

            {/* ATHLETE EXERCISE COMPLETION & CONGRATS EMAIL DISPATCHER */}
            <div className="lg:col-span-12 bg-white dark:bg-[#121216] p-5 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-6 shadow-xs text-left">
              <div className="flex items-center gap-3 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-[#D4AF37]/15 text-amber-700 dark:text-[#F4D06F] flex items-center justify-center shrink-0 border border-amber-300 dark:border-[#D4AF37]/30">
                  <CheckCircle2 className="w-5 h-5 text-amber-600 dark:text-[#F4D06F]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                    Athlete Exercise Completion & Congrats Email Trigger
                  </h3>
                  <p className="text-xs text-[#525252] dark:text-neutral-400 mt-0.5">
                    Test and trigger the automated 'Congrats' email sent to an athlete whenever an exercise or daily workout routine is completed.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                
                {/* Target Email */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Recipient Email</label>
                  <input
                    type="email"
                    value={congratsEmailTo}
                    onChange={(e) => setCongratsEmailTo(e.target.value)}
                    placeholder="e.g. muzikworld08@gmail.com"
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                {/* Recipient Name */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Athlete Name</label>
                  <input
                    type="text"
                    value={congratsAthleteName}
                    onChange={(e) => setCongratsAthleteName(e.target.value)}
                    placeholder="Athlete Name"
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                {/* Challenge / Program Title */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Program / Challenge</label>
                  <input
                    type="text"
                    value={congratsProgram}
                    onChange={(e) => setCongratsProgram(e.target.value)}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                {/* Day Number */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Day Completed (1-90)</label>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={congratsDay}
                    onChange={(e) => setCongratsDay(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                {/* Estimated Calories */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">Estimated Burn (Kcal)</label>
                  <input
                    type="number"
                    min="50"
                    max="2000"
                    value={congratsCalories}
                    onChange={(e) => setCongratsCalories(Math.max(50, parseInt(e.target.value) || 300))}
                    className="w-full min-h-[42px] text-xs font-bold p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>

              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4">
                <button
                  onClick={handleSendCongratsEmail}
                  disabled={congratsLoading}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-3 bg-[#E53935] text-white hover:bg-[#C62828] disabled:bg-neutral-300 dark:disabled:bg-neutral-800 disabled:text-neutral-500 font-sans font-extrabold text-xs uppercase rounded-xl shadow-xs transition duration-150 cursor-pointer text-center inline-flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{congratsLoading ? "Dispatching Email..." : "Trigger Exercise Congrats Email (sendEmail)"}</span>
                </button>

                {congratsStatus && (
                  <p className={`text-xs font-bold p-3 rounded-xl ${
                    congratsStatus.includes("successfully") ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30" : "text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/30"
                  }`}>
                    {congratsStatus}
                  </p>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

      {/* VIEW: CARDIO & GPS PLATFORM HUB */}
      {activeAdminTab === "cardio" && (
        <div className="max-w-6xl mx-auto animate-fade-in">
          <AdminCardioManager />
        </div>
      )}

      {/* VIEW: STRENGTH RANKINGS & VERIFICATION */}
      {activeAdminTab === "strength" && (
        <div className="max-w-6xl mx-auto animate-fade-in">
          <AdminStrengthPanel />
        </div>
      )}

      {/* VIEW: UNIVERSAL TIMER & AUTOMATIC REST SETTINGS */}
      {activeAdminTab === "timer-settings" && (
        <div className="max-w-6xl mx-auto animate-fade-in">
          <AdminTimerSettingsPanel />
        </div>
      )}

      {/* VIEW: PUSH NOTIFICATIONS & DAILY MESSAGING */}
      {activeAdminTab === "notifications" && (
        <div className="max-w-6xl mx-auto animate-fade-in">
          <AdminNotificationsPanel />
        </div>
      )}

      {/* VIEW 5: PAYSTACK GATEWAY & WEBHOOKS */}
      {activeAdminTab === "paystack" && (
        <div className="max-w-4xl mx-auto animate-fade-in space-y-8">
          <AdminSubscriptionPricingPanel />
          
          <div className="bg-white dark:bg-[#121216] p-5 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-6 shadow-xs">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 pb-5">
              <div>
                <h3 className="text-base font-black text-[#171717] dark:text-white uppercase flex items-center gap-2">
                  <Globe className="w-5 h-5 text-[#E53935]" />
                  Paystack Payment Gateway Status
                </h3>
                <p className="text-xs text-[#525252] dark:text-neutral-400 mt-1">
                  AlexFitnessHub uses server-side Paystack webhooks and REST verification as the source of truth for Premium Athlete subscriptions.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={fetchPaystackStatus}
                  disabled={loadingStatus}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
                  Refresh Gateway
                </button>
              </div>
            </div>

            {/* MODE ALERT */}
            {paystackStatus?.keyMismatch ? (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-200 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <span className="font-bold">Key Mode Mismatch Detected:</span>
                  <p>Your Paystack Secret Key and Public Key are in different modes (one is Test, one is Live). Please ensure both keys in your environment settings are in the same mode.</p>
                </div>
              </div>
            ) : (
              <div className={`p-4 rounded-2xl border flex items-center justify-between ${
                paystackStatus?.isLive 
                  ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
                  : paystackStatus?.isTest
                  ? "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-200"
                  : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 text-[#525252] dark:text-neutral-300"
              }`}>
                <div className="flex items-center gap-3">
                  <span className={`h-3 w-3 rounded-full shrink-0 ${
                    paystackStatus?.isLive ? "bg-emerald-500 dark:bg-emerald-400 animate-pulse" : paystackStatus?.isTest ? "bg-blue-500 dark:bg-blue-400" : "bg-neutral-400 dark:bg-neutral-500"
                  }`} />
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider font-mono">
                      {paystackStatus?.mode || "Configuration Status"}
                    </div>
                    <p className="text-[11px] opacity-85">
                      {paystackStatus?.isLive
                        ? "Live production gateway active. Real payments from athletes are verified securely on the backend."
                        : paystackStatus?.isTest
                        ? "Test sandbox keys active. Payments use test card numbers for staging verification."
                        : "Keys configured securely in backend environment variables."}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* STATUS CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
              <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <span className="text-[10px] text-[#525252] dark:text-neutral-400 uppercase font-mono font-bold tracking-wider">Secret Key (`PAYSTACK_SECRET_KEY`)</span>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[#171717] dark:text-white">
                    {paystackStatus?.secretKeySet ? "Securely Stored ✓" : "Not Configured"}
                  </span>
                  <span className={`h-2.5 w-2.5 rounded-full ${paystackStatus?.secretKeySet ? "bg-emerald-500 dark:bg-emerald-400" : "bg-amber-500 dark:bg-amber-400"}`} />
                </div>
                <p className="text-[9px] text-[#525252] dark:text-neutral-400 font-mono">
                  Environment: <code className="text-[#171717] dark:text-neutral-200 font-bold">{paystackStatus?.secretKeySet ? "Server-side Secret (Invisible)" : "Pending Configuration"}</code>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <span className="text-[10px] text-[#525252] dark:text-neutral-400 uppercase font-mono font-bold tracking-wider">Public Key (`PAYSTACK_PUBLIC_KEY`)</span>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-[#171717] dark:text-white">
                    {paystackStatus?.publicKeySet ? "Securely Stored ✓" : "Standard"}
                  </span>
                  <span className={`h-2.5 w-2.5 rounded-full ${paystackStatus?.publicKeySet ? "bg-emerald-500 dark:bg-emerald-400" : "bg-blue-500 dark:bg-blue-400"}`} />
                </div>
                <p className="text-[9px] text-[#525252] dark:text-neutral-400 font-mono">
                  Environment: <code className="text-[#171717] dark:text-neutral-200 font-bold">{paystackStatus?.publicKeySet ? "Active on Gateway" : "Standard"}</code>
                </p>
              </div>
            </div>

            {/* INTEGRATION TARGETS & SETUP GUIDE */}
            <div className="space-y-4 pt-2">
              
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">
                    Live Webhook URL (Paste into Paystack Dashboard Settings → API Keys & Webhooks)
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={paystackStatus?.detectedWebhookUrl || ""}
                    className="w-full min-h-[42px] text-xs font-mono p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 focus:outline-none"
                  />
                  <button
                    onClick={() => copyToClipboard(paystackStatus?.detectedWebhookUrl || "", "webhook")}
                    className="min-h-[42px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 transition flex items-center justify-center text-xs text-[#171717] dark:text-white font-bold cursor-pointer shrink-0 gap-1.5 shadow-xs"
                  >
                    {copiedField === "webhook" ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>Copy</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                  Paystack delivers asynchronous `charge.success` notifications to this endpoint. The server validates HMAC SHA-512 signatures and immediately upgrades the athlete.
                </p>
              </div>

              <div className="space-y-1.5 pt-2">
                <label className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-[#525252] dark:text-neutral-400">
                  Callback / Redirect URL (Optional fallback in Paystack Dashboard)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={paystackStatus?.detectedCallbackUrl || ""}
                    className="w-full min-h-[42px] text-xs font-mono p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 focus:outline-none"
                  />
                  <button
                    onClick={() => copyToClipboard(paystackStatus?.detectedCallbackUrl || "", "callback")}
                    className="min-h-[42px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 transition flex items-center justify-center text-xs text-[#171717] dark:text-white font-bold cursor-pointer shrink-0 gap-1.5 shadow-xs"
                  >
                    {copiedField === "callback" ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>Copy</span>
                  </button>
                </div>
              </div>

            </div>

            {/* RECENT PAYMENTS LOG */}
            <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider font-mono text-[#525252] dark:text-neutral-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Recent Verified Paystack Payments ({paystackStatus?.recentPayments?.length || 0})
              </h4>
              
              {paystackStatus?.recentPayments && paystackStatus.recentPayments.length > 0 ? (
                <div className="rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden">
                  <div className="sm:hidden px-3 py-2 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono text-[#525252] dark:text-neutral-400 flex items-center justify-between">
                    <span>← Swipe horizontally for full ledger →</span>
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="bg-[#F7F7F7] dark:bg-[#18181D] text-[10px] uppercase font-mono text-[#525252] dark:text-neutral-400 border-b border-[#E5E5E5] dark:border-neutral-800">
                      <tr>
                        <th className="p-3">Reference</th>
                        <th className="p-3">User Email</th>
                        <th className="p-3">Plan</th>
                        <th className="p-3">Amount</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/80">
                      {paystackStatus.recentPayments.map((p: any) => (
                        <tr key={p.id || p.reference} className="hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]/60">
                          <td className="p-3 font-mono font-bold text-[#171717] dark:text-white">{p.reference}</td>
                          <td className="p-3 text-[#525252] dark:text-neutral-300">{p.email || p.userId || "—"}</td>
                          <td className="p-3 capitalize font-semibold text-[#525252] dark:text-neutral-300">{p.plan || "Monthly"}</td>
                          <td className="p-3 font-bold text-emerald-700 dark:text-emerald-400">NGN {p.amount ? p.amount.toLocaleString() : "19,999"}</td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              {p.status || "success"}
                            </span>
                          </td>
                          <td className="p-3 text-[#525252] dark:text-neutral-400 font-mono text-[11px]">
                            {p.paidAt || p.timestamp ? new Date(p.paidAt || p.timestamp).toLocaleDateString() : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#525252] dark:text-neutral-400 text-xs">
                  No verified payments recorded in database yet. Payments will automatically appear here as athletes upgrade.
                </div>
              )}
            </div>

          </div>

        </div>
      )}

        </main>
      </div>

    </div>
  );
}
