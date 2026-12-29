import React, { useState, useEffect, useRef } from "react";
import { useApp, checkIsUserPremium, isEmailAdmin } from "../context/AppContext";
import { motion, AnimatePresence } from "motion/react";
import { 
  TrendingUp, Calendar, CheckCircle, Award, 
  BookOpen, ChevronRight, Play, Star, Plus, 
  Trash2, Bell, Sparkles, RefreshCw, Activity, 
  CheckCircle2, Info, ArrowRight, ShieldCheck,
  Flame, Droplet, Clock, Coffee, ChevronDown,
  ChevronUp, Scale, AlertCircle, Dumbbell,
  MessageSquare, ChefHat, Tv, Users, Menu, X,
  Timer, RotateCcw, Pause, Heart, Info as InfoIcon, FileText, Camera, Settings
} from "lucide-react";
import { MyDigitalProductsView } from "./pdf/MyDigitalProductsView";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { isCapacitorNative } from "../platform/apiClient";
import { captureNativePhoto } from "../platform/nativeMedia";
import MobileDashboardStrip from "./MobileDashboardStrip";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { CameraCaptureModal, compressImageFile } from "./CameraCaptureModal";
import PWAInstallButton from "./PWAInstallButton";

// Lazy-load heavy workspace views so opening the dashboard never downloads all 9 tabs at once
const WorkoutLibrary = lazyWithRetry(() => import("./WorkoutLibrary"), "DashWorkoutLibrary");
const WorkoutVideos = lazyWithRetry(() => import("./WorkoutVideos"), "DashWorkoutVideos");
const SavedExercisesView = lazyWithRetry(() => import("./SavedExercisesView"), "DashSavedExercises");
const NutritionView = lazyWithRetry(() => import("./NutritionView"), "DashNutrition");
const DailyPlanView = lazyWithRetry(() => import("./DailyPlanView"), "DashDailyPlan");
const CoachView = lazyWithRetry(() => import("./CoachView"), "DashCoach");
const CommunityView = lazyWithRetry(() => import("./CommunityView"), "DashCommunity");
const DailyCalibrationDesk = lazyWithRetry(() => import("./DailyCalibrationDesk"), "DashCalibration");
const ProgressTrackerView = lazyWithRetry(() => import("./ProgressTrackerView"), "DashProgressTracker");

import PageHero from "./PageHero";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import ContinueProgramTracker from "./ContinueProgramTracker";
import ConsistencyStreakCounter from "./ConsistencyStreakCounter";
import AppleHealthSyncCard from "./AppleHealthSyncCard";
import OfflineMediaPackCard from "./OfflineMediaPackCard";
import { getWorkoutForProgramAndDay } from "../data/challengeEngineDatabase";
import { subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveAthleteTier, resolveActiveProgramId } from "../utils/athleteContext";
import { formatLocalDate, useLocalDateKey } from "../services/dateTimeService";

const DashTabFallback = () => (
  <div className="py-12 space-y-4 animate-pulse">
    <div className="h-6 w-52 bg-[#E5E5E5] dark:bg-[#303030] rounded-lg" />
    <div className="h-36 w-full bg-[#F7F7F7] dark:bg-[#141414] rounded-2xl border border-[#E5E5E5] dark:border-[#303030]" />
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="h-28 bg-[#F7F7F7] dark:bg-[#141414] rounded-2xl border border-[#E5E5E5] dark:border-[#303030]" />
      <div className="h-28 bg-[#F7F7F7] dark:bg-[#141414] rounded-2xl border border-[#E5E5E5] dark:border-[#303030]" />
    </div>
  </div>
);

interface DashboardProps {
  activeView?: string;
  setView: (view: string) => void;
}

export default function DashboardView({ activeView = "dashboard", setView }: DashboardProps) {
  const { 
    user, 
    loading,
    weightLogs, 
    addWeightLogAction,
    vitalsLogs,
    addVitalsLogAction,
    updateProfilePicture,
    weeklyReports,
    loadWeeklyReports,
    triggerWeeklyReportGeneration,
    activityLogs,
    theme,
    setTheme,
    resetAllSettings
  } = useApp();

  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await resetAllSettings();
      setShowResetModal(false);
    } catch (e) {
      console.error("Failed to reset settings:", e);
    } finally {
      setIsResetting(false);
    }
  };

  const isPremium = checkIsUserPremium(user) || Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));

  const getSubscriptionExpiryDays = () => {
    if (!user || !user.subscriptionExpiry || user.subscriptionStatus !== "premium") return null;
    const expiry = new Date(user.subscriptionExpiry);
    const now = new Date();
    const diffTime = expiry.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const expiryDays = getSubscriptionExpiryDays();
  const showExpiryAlert = expiryDays !== null && expiryDays >= 0 && expiryDays <= 7;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [profileUploadError, setProfileUploadError] = useState<string | null>(null);
  const [showAvatarCameraModal, setShowAvatarCameraModal] = useState(false);

  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setProfileUploadError(null);
      if (file.size > 35_000_000) {
        setProfileUploadError("Image must be smaller than 35MB.");
        return;
      }
      try {
        const compressed = await compressImageFile(file, 1024, 0.86);
        const permanentCloudUrl = await uploadMediaToCloud(compressed.file, `avatar_${user?.uid || "guest"}`, "image");
        if (permanentCloudUrl) {
          await updateProfilePicture(permanentCloudUrl);
        }
      } catch (err) {
        console.error("Failed to update profile picture to cloud storage:", err);
        setProfileUploadError("Failed to upload image. Please try again.");
      } finally {
        e.target.value = "";
      }
    }
  };

  const handleAvatarClick = async () => {
    if (!isCapacitorNative()) {
      setShowAvatarCameraModal(true);
      return;
    }
    setProfileUploadError(null);
    try {
      const captured = await captureNativePhoto("gallery", "avatar");
      if (!captured) return;
      const permanentCloudUrl = await uploadMediaToCloud(
        captured.file,
        `avatar_${user?.uid || "guest"}`,
        "image"
      );
      if (permanentCloudUrl) {
        await updateProfilePicture(permanentCloudUrl);
      }
    } catch (err: any) {
      console.error("Failed to update native profile picture:", err);
      setProfileUploadError(err?.message || "Failed to upload image. Please try again.");
    }
  };

  // Active workspace tab out of the 13 sections
  // Defaulting to "workouts"
  const [activeTab, setActiveTab] = useState<string>("workouts");

  // Keep position on activeTab change

  // Auto-redirect and guard for non-premium users removed to support Free Dashboard with in-tab locks
  useEffect(() => {
    // If navigating directly from the Navbar, align the active tab with the clicked view ID
    if (activeView === "weekly-reports") setActiveTab("reports");
    else if (activeView === "progress-tracker" || activeView === "tracker") setActiveTab("progress-tracker");
    else if (activeView === "daily-habit-tracker") setActiveTab("habits");
    else if (activeView === "daily-calibration-desk") setActiveTab("calibration");
    else if (activeView === "handbook") setActiveTab("handbook");
    else if (activeView === "weight-trajectory") setActiveTab("trajectory");
    else if (activeView === "workouts") setActiveTab("workouts");
    else if (activeView === "routines-sets") setActiveTab("routines");
    else if (activeView === "videos") setActiveTab("videos");
    else if (activeView === "saved-exercises") setActiveTab("saved");
    else if (activeView === "nutrition") setActiveTab("nutrition");
    else if (activeView === "my-plan") setActiveTab("plan");
    else if (activeView === "ai-coach") setActiveTab("coach");
    else if (activeView === "community") setActiveTab("community");
    else if (activeView === "my-digital-products" || activeView === "digital-products") setActiveTab("digital-products");
  }, [activeView]);

  // Load weekly reports on mount
  useEffect(() => {
    if (user?.uid && isPremium) {
      loadWeeklyReports().catch(err => console.warn("Failed to load reports:", err));
    }
  }, [user?.uid, isPremium]);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 min-h-screen bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white w-full max-w-full overflow-x-hidden space-y-6 transition-colors duration-200">
      {/* Athlete Profile Header Strip */}
      <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl p-4 sm:p-5 border border-[#E5E5E5] dark:border-[#303030] shadow-sm dark:shadow-lg flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleProfilePicUpload} 
            accept="image/*" 
            className="hidden" 
          />
          <div 
            onClick={handleAvatarClick}
            className="relative w-11 h-11 rounded-full group cursor-pointer overflow-hidden shadow-sm flex items-center justify-center shrink-0 border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414]"
            title="Click to upload/change profile photo"
          >
            {user?.photoURL && user.photoURL.trim() !== "" ? (
              <img src={user.photoURL} alt={user.displayName || "User"} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full bg-gradient-to-tr from-[#E10600] to-[#B71C1C] flex items-center justify-center text-white font-black text-sm uppercase">
                {user?.displayName ? user.displayName[0] : "A"}
              </div>
            )}
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[8px] text-white font-black uppercase tracking-wider transition-opacity duration-150">
              Edit
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black truncate uppercase tracking-tight font-sans text-[#171717] dark:text-white">
                {user?.displayName || "Elite Athlete"}
              </h2>
              {isPremium ? (
                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-[#B38B1E] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-2 py-0.5 rounded-full">
                  👑 Premium Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-[#666666] dark:text-[#BDBDBD] bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] px-2 py-0.5 rounded-full">
                  ⭐ Free Plan
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-[#666666] dark:text-[#BDBDBD] truncate font-mono mt-0.5">
              {user?.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto justify-start lg:justify-end">
          <CloudSyncStatusBadge compact />
          <button
            type="button"
            onClick={() => setView("settings")}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            title="Open App Appearance & Workout Notification Settings"
          >
            <Settings className="w-3.5 h-3.5 text-[#E10600]" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={handleAvatarClick}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider text-[#B38B1E] dark:text-[#F4D06F] bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#D4AF37]/15 border border-[#D4AF37]/35 transition-all cursor-pointer flex items-center gap-1.5"
            title="Capture profile photo with camera or upload an image"
          >
            <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Photo / Camera</span>
          </button>
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] hover:text-[#E10600] bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#E10600]/10 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 transition-all cursor-pointer flex items-center gap-1.5"
            title="Reset settings, calibration targets and filters to fresh defaults without deleting your data"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E10600]" />
            <span>Reset Settings</span>
          </button>
        </div>
      </div>

      {/* Prominent Mobile App Install Banner (auto-hides if already standalone) */}
      <PWAInstallButton variant="banner" />

      {profileUploadError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center justify-between gap-2">
          <span>{profileUploadError}</span>
          <button
            type="button"
            onClick={() => setProfileUploadError(null)}
            className="text-[10px] uppercase font-mono hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <CameraCaptureModal
        isOpen={showAvatarCameraModal}
        title="Update Athlete Profile Photo"
        defaultFacingMode="user"
        onClose={() => setShowAvatarCameraModal(false)}
        onCapture={async (result) => {
          setProfileUploadError(null);
          const permanentCloudUrl = await uploadMediaToCloud(
            result.file,
            `avatar_${user?.uid || "guest"}`,
            "image"
          );
          if (permanentCloudUrl) {
            await updateProfilePicture(permanentCloudUrl);
          } else {
            await updateProfilePicture(result.dataUrl);
          }
        }}
      />

      <MobileDashboardStrip
        setView={setView}
        activityLogs={activityLogs}
        userName={user?.displayName}
      />

      {profileUploadError && (
        <div className="p-3 rounded-xl bg-[#E53935]/15 border border-[#E53935]/35 text-[#FF8A80] text-xs font-bold flex items-center justify-between gap-2">
          <span>{profileUploadError}</span>
          <button
            type="button"
            onClick={() => setProfileUploadError(null)}
            className="text-[10px] font-black uppercase px-2 py-0.5 rounded hover:bg-[#E53935]/20 cursor-pointer text-white"
          >
            Dismiss
          </button>
        </div>
      )}
          
          {/* Expiry Notification Banner */}
          {showExpiryAlert && (
            <div className="bg-[#D4AF37]/10 border border-[#D4AF37]/35 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fade-in shadow-xs">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-[#D4AF37]/15 text-[#D4AF37] rounded-xl shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-sans font-black uppercase tracking-wider text-[#B38B1E] dark:text-[#F4D06F]">
                    Premium Subscription Expiring Soon
                  </h4>
                  <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] mt-1 leading-relaxed font-semibold">
                    Your premium subscription is expiring in <strong className="font-extrabold text-[#171717] dark:text-white">{expiryDays === 0 ? "today" : expiryDays === 1 ? "1 day" : `${expiryDays} days`}</strong> on {formatLocalDate(user!.subscriptionExpiry!, user?.timeZone, { month: 'long', day: 'numeric', year: 'numeric' })}. Renew now to preserve full access to elite training library, custom nutritional splits, active AI coaching, and biometrics.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setView("pricing")}
                className="w-full sm:w-auto px-4 py-2.5 bg-[#D4AF37] hover:bg-[#B89228] text-black text-[10px] font-sans font-black uppercase tracking-wider rounded-xl transition shadow-xs whitespace-nowrap cursor-pointer shrink-0"
              >
                Renew Premium Now
              </button>
            </div>
          )}

          {/* Alex's Premium Insights Card for Premium Users */}
          {isPremium && (
            <div className="bg-white dark:bg-gradient-to-br dark:from-[#1C1C1C] dark:via-[#141414] dark:to-[#1D0B0C] text-[#171717] dark:text-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 border border-[#D4AF37]/40 shadow-sm dark:shadow-lg relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-[#E10600]/10 rounded-full blur-3xl pointer-events-none" />
              <div className="flex items-center gap-2 mb-2">
                <Sparkles className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <h3 className="text-base sm:text-lg font-black uppercase tracking-wider text-[#B38B1E] dark:text-[#D4AF37] font-mono">
                  Alex's Premium Insights
                </h3>
                <span className="ml-auto text-[9px] font-mono font-bold bg-[#D4AF37]/15 text-[#B38B1E] dark:text-[#F4D06F] border border-[#D4AF37]/35 px-2 py-0.5 rounded-full uppercase">
                  Verified Subscriber
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD] mb-4 leading-relaxed font-sans">
                Welcome to the premium hub! Here are high-fidelity capabilities designed exclusively for you:
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-[#E5E5E5] dark:border-[#303030]">
                <div className="bg-[#F7F7F7] dark:bg-white/5 border border-[#E5E5E5] dark:border-white/10 rounded-xl p-3.5 hover:border-[#E10600]/40 transition">
                  <h4 className="text-xs font-bold text-[#171717] dark:text-white uppercase tracking-wide flex items-center gap-2 mb-1">
                    <span className="w-2 h-2 rounded-full bg-[#E10600]" />
                    520+ Exercise Database
                  </h4>
                  <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed pl-4">
                    Access video-guided movement tutorials on the main library segment with absolute target sets.
                  </p>
                </div>

                <div className="bg-[#F7F7F7] dark:bg-white/5 border border-[#E5E5E5] dark:border-white/10 rounded-xl p-3.5 hover:border-[#D4AF37]/40 transition">
                  <h4 className="text-xs font-bold text-[#171717] dark:text-white uppercase tracking-wide flex items-center gap-2 mb-1">
                    <span className="w-2 h-2 rounded-full bg-[#D4AF37]" />
                    Dynamic AI Regeneration Daily
                  </h4>
                  <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed pl-4">
                    Utilize feedback triggers to automatically loosen or tighten calories parameters and target protocols.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Visual Consistency Streak Counter */}
          <ConsistencyStreakCounter onNavigate={setView} />

          {/* Active Programs - Continue Where You Stopped Widget */}
          <ContinueProgramTracker onNavigate={setView} />

          {/* Synchronized Apple Health & Offline Workout GIF Pack Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 my-6">
            <AppleHealthSyncCard onNavigate={setView} />
            <OfflineMediaPackCard />
          </div>

          {/* Main workspace section renderer */}
          <div className="transition-all duration-300 bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-[#E5E5E5] dark:border-[#303030] shadow-sm dark:shadow-lg min-h-[75vh] w-full max-w-full min-w-0">
            <AnimatePresence>
              {!isPremium && ["handbook", "reports"].includes(activeTab) ? (
                <motion.div
                  key="lock-card"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1, ease: "easeOut" }}
                >
                  <PremiumLockCard 
                    setView={setView}
                    tabLabel={
                      activeTab === "plan" ? "Athletic Daily Plan" :
                      activeTab === "coach" ? "AI Personal Coach" :
                      activeTab === "nutrition" ? "Nutrition Macro Planner" :
                      activeTab === "videos" ? "Technique Video Guides" :
                      activeTab === "handbook" ? "Science Handbook" :
                      activeTab === "reports" ? "Weekly Biometric Audits" :
                      activeTab === "calibration" ? "Physiological Calibration Desk" :
                      activeTab === "trajectory" ? "Weight Recomposition Trajectory" :
                      activeTab === "habits" ? "Habit Compliance Tracker" :
                      "Athlete Community Hub"
                    } 
                  />
                </motion.div>
              ) : (
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.1, ease: "easeOut" }}
                >
                  <React.Suspense fallback={<DashTabFallback />}>
                  {/* 1. Workouts Section */}
                  {activeTab === "workouts" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Specialized <span className="text-[#E10600]">Workout Library</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Select elite sports science programs, custom splits, and home resistance sessions.
                        </p>
                      </div>
                      <WorkoutLibrary setView={setView} />
                    </div>
                  )}

                  {/* 2. Routines & Sets (Custom Dynamic Suite) */}
                  {activeTab === "routines" && <RoutinesAndSetsView />}

                  {/* 3. Daily Plan */}
                  {activeTab === "plan" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          My Daily <span className="text-[#E10600]">Athletic Plan</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Your dynamic, fully integrated split generator and custom daily exercise checklist.
                        </p>
                      </div>
                      <DailyPlanView />
                    </div>
                  )}

                  {/* 4. Saved Exercises */}
                  {activeTab === "saved" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Personalized <span className="text-[#E10600]">Catalog</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Browse, log, and access workouts saved specifically for your current fitness trajectory.
                        </p>
                      </div>
                      <SavedExercisesView setView={setView} />
                    </div>
                  )}

                  {/* 5. AI Sports Coach */}
                  {activeTab === "coach" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Elite <span className="text-[#E10600]">AI Personal Coach</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Get instant bio-mechanical form feedback, metabolic calculators, and tailored routine optimization tips.
                        </p>
                      </div>
                      <CoachView />
                    </div>
                  )}

                  {/* 6. Nutrition Planner */}
                  {activeTab === "nutrition" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Macro <span className="text-[#E10600]">Caloric Targets</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Configure meals, macro targets, dynamic metabolic calculations, and macro guidelines.
                        </p>
                      </div>
                      <NutritionView />
                    </div>
                  )}

                  {/* 7. Workout Videos */}
                  {activeTab === "videos" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Form <span className="text-[#E10600]">Video Guides</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Stream crystal-clear, high-definition instructional video workouts featuring perfect technique demonstrations.
                        </p>
                      </div>
                      <WorkoutVideos />
                    </div>
                  )}

                  {/* 8. Handbook */}
                  {activeTab === "handbook" && <HandbookView />}

                  {/* 8b. Progress & Activity Tracker */}
                  {activeTab === "progress-tracker" && (
                    <ProgressTrackerView setView={setView} />
                  )}

                  {/* 9. Weekly Audits */}
                  {activeTab === "reports" && <WeeklyReportsView reports={weeklyReports} onGenerate={triggerWeeklyReportGeneration} />}

                  {/* 10. Calibration Desk */}
                  {activeTab === "calibration" && <CalibrationDeskView />}

                  {/* 11. Weight Trajectory */}
                  {activeTab === "trajectory" && <TrajectoryView logs={weightLogs} onLog={addWeightLogAction} userWeight={user?.weight || 80} />}

                  {/* 12. Habit Tracker */}
                  {activeTab === "habits" && <HabitTrackerView />}

                  {/* 13. Athlete Community */}
                  {activeTab === "community" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                          Athlete <span className="text-[#E10600]">Community Hub</span>
                        </h2>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          Connect, share splits, and discuss sports science breakthroughs with other elite members.
                        </p>
                      </div>
                      <CommunityView />
                    </div>
                  )}

                  {/* 14. My Digital Products & Printable PDFs */}
                  {(activeTab === "digital-products" || activeTab === "my-pdfs") && (
                    <div className="space-y-6">
                      <MyDigitalProductsView onNavigateStore={() => setView("printable-pdfs")} />
                    </div>
                  )}
                  </React.Suspense>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

        {/* Reset Settings Confirmation Modal */}
        <AnimatePresence>
          {showResetModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="bg-white dark:bg-[#1C1C1C] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E5E5E5] dark:border-[#303030] space-y-4 text-[#171717] dark:text-white"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#E10600]/15 text-[#E10600] flex items-center justify-center shrink-0 border border-[#E10600]/30">
                    <RotateCcw className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
                      Reset Settings & Start New
                    </h3>
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                      Refresh preferences while safeguarding your data
                    </p>
                  </div>
                </div>

                <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#141414] rounded-xl border border-[#E5E5E5] dark:border-[#303030] text-xs text-[#666666] dark:text-[#BDBDBD] space-y-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span><strong className="text-[#171717] dark:text-white">Your data is safe:</strong> Workout history, logs, saved exercises, profiles, and account credentials are never deleted.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <RotateCcw className="w-4 h-4 text-[#E10600] shrink-0 mt-0.5" />
                    <span><strong className="text-[#171717] dark:text-white">What gets reset:</strong> Active search filters, calibration goals, theme settings, and navigation state will be restored to fresh defaults.</span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    disabled={isResetting}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#2A2A2A] transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmReset}
                    disabled={isResetting}
                    className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-[#E10600] hover:bg-[#C10500] transition-all cursor-pointer shadow-sm flex items-center gap-2"
                  >
                    {isResetting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Resetting...</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Confirm & Start New</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
    </div>
  );
}

function PremiumLockCard({ tabLabel, setView }: { tabLabel: string; setView: (view: string) => void }) {
  return (
    <div className="max-w-md mx-auto py-12 px-4 text-center animate-fade-in">
      <div className="p-8 rounded-3xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] shadow-lg space-y-4">
        <div className="h-12 w-12 bg-[#E10600]/15 text-[#E10600] rounded-full flex items-center justify-center mx-auto border border-[#E10600]/30">
          <ShieldCheck className="w-6 h-6 animate-pulse" />
        </div>
        <h2 className="text-sm font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
          {tabLabel} Locked
        </h2>
        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] leading-relaxed font-semibold">
          This feature requires an active Alex Fitness Hub Premium subscription. Unlock our complete sports science training protocols, macro nutrition planners, 24/7 AI personal coaching, and progressive biometric tracking.
        </p>
        <div className="pt-2">
          <button
            onClick={() => setView("pricing")}
            className="w-full py-2.5 bg-[#E10600] hover:bg-[#C10500] text-white text-[10px] font-sans font-black uppercase tracking-wider rounded-xl transition shadow-md cursor-pointer"
          >
            Unlock Premium Access
          </button>
        </div>
      </div>
    </div>
  );
}

// =========================================================
// CUSTOM INTERACTIVE ROUTINES & SETS SUBVIEW (ROUTINES)
// =========================================================
interface LoggedSet {
  id: string;
  weight: number;
  reps: number;
  type: "Standard" | "Superset" | "Drop Set";
  done: boolean;
}

interface RoutineExercise {
  id: string;
  name: string;
  gifUrl?: string;
  targetMuscles?: string | string[];
  sets: LoggedSet[];
}

const CANONICAL_PROGRAM_OPTIONS = [
  { id: "immortal_90", name: "Immortal 90 Men", desc: "Flagship Hypertrophy, Strength & 7-Day Split" },
  { id: "home_180", name: "180 Day Home Workout Challenge", desc: "Zero equipment progressive overload & 5KM cardio" },
  { id: "women_confidence", name: "Women Confidence Program", desc: "180-Day progressive transformation & glute shaping" },
  { id: "belly_fat_shred", name: "Belly Fat Shred System", desc: "5-Month core, fat oxidation & metabolic conditioning" },
  { id: "posture_vitality", name: "Posture Correction Challenge", desc: "Spinal decompression & structural realignment" },
  { id: "lifestyle_academy", name: "Programs & Academy", desc: "Daily structured physique splits & longevity" }
];

function RoutinesAndSetsView() {
  const { exercises } = useCentralizedExercises();
  const { user } = useApp();

  const [selectedProgramId, setSelectedProgramId] = useState<string>(() => resolveActiveProgramId(user));
  const [selectedDayNumber, setSelectedDayNumber] = useState<number>(1);
  const [selectedTier, setSelectedTier] = useState<"beginner" | "intermediate" | "advanced">(() => resolveAthleteTier(user));
  const [scheduleTick, setScheduleTick] = useState<number>(0);

  // Subscribe to schedule overrides updates from the Admin Challenge Engine
  useEffect(() => {
    const unsub = subscribeScheduleOverrides(() => setScheduleTick(t => t + 1));
    return () => {
      unsub();
    };
  }, []);

  // Dynamically resolve workout from Admin Challenge Engine
  const workoutPlan = React.useMemo(() => {
    return getWorkoutForProgramAndDay(
      selectedProgramId,
      selectedDayNumber,
      exercises,
      { fitnessLevel: selectedTier }
    );
  }, [selectedProgramId, selectedDayNumber, selectedTier, scheduleTick, exercises]);

  const [activeExercises, setActiveExercises] = useState<RoutineExercise[]>([]);

  // Sync activeExercises whenever workoutPlan changes
  useEffect(() => {
    if (workoutPlan && workoutPlan.exercises) {
      const routineList: RoutineExercise[] = workoutPlan.exercises.map((ex: any, idx: number) => {
        const setsCount = typeof ex.sets === "number" ? ex.sets : parseInt(String(ex.sets || "3"), 10) || 3;
        const repsCount = parseInt(String(ex.reps || "10"), 10) || 10;
        return {
          id: ex.id || `drill_${idx + 1}`,
          name: ex.exerciseName || ex.name,
          gifUrl: ex.gifUrl || ex.customMediaUrl || "",
          targetMuscles: ex.muscleGroup || [workoutPlan.meta.category || "Full Body"],
          sets: Array.from({ length: setsCount }).map((_, sIdx) => ({
            id: `s_${idx}_${sIdx + 1}`,
            weight: 30 + (sIdx * 5),
            reps: repsCount,
            type: "Standard" as const,
            done: false
          }))
        };
      });
      setActiveExercises(routineList);
    } else {
      setActiveExercises([]);
    }
  }, [workoutPlan]);

  // Rest Timer State
  const [timerPreset, setTimerPreset] = useState(90); // default 90 seconds
  const [timeLeft, setTimeLeft] = useState(90);
  const [timerActive, setTimerActive] = useState(false);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const [timerDoneFlash, setTimerDoneFlash] = useState(false);

  // Play rest timer audio / flash
  useEffect(() => {
    if (timerActive) {
      timerIntervalRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timerIntervalRef.current!);
            setTimerActive(false);
            setTimerDoneFlash(true);
            setTimeout(() => setTimerDoneFlash(false), 4000);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [timerActive]);

  const handleStartTimer = (seconds: number) => {
    setTimerPreset(seconds);
    setTimeLeft(seconds);
    setTimerActive(true);
    setTimerDoneFlash(false);
  };

  const handleToggleTimer = () => {
    setTimerActive(!timerActive);
  };

  const handleResetTimer = () => {
    setTimerActive(false);
    setTimeLeft(timerPreset);
    setTimerDoneFlash(false);
  };

  // Add a custom exercise to active list
  const [customExName, setCustomExName] = useState("");
  const handleAddCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customExName.trim()) return;
    const newEx: RoutineExercise = {
      id: "cust_" + Date.now(),
      name: customExName.trim(),
      sets: [{ id: "set_" + Date.now(), weight: 0, reps: 10, type: "Standard", done: false }]
    };
    setActiveExercises([...activeExercises, newEx]);
    setCustomExName("");
  };

  // Set-level management
  const handleAddSet = (exerciseId: string) => {
    setActiveExercises(prev => prev.map(ex => {
      if (ex.id === exerciseId) {
        const lastSet = ex.sets[ex.sets.length - 1];
        const weight = lastSet ? lastSet.weight : 40;
        const reps = lastSet ? lastSet.reps : 10;
        const type = lastSet ? lastSet.type : "Standard";
        return {
          ...ex,
          sets: [...ex.sets, { id: "set_" + Math.random().toString(36).substring(2, 9), weight, reps, type, done: false }]
        };
      }
      return ex;
    }));
  };

  const handleRemoveSet = (exerciseId: string, setId: string) => {
    setActiveExercises(prev => prev.map(ex => {
      if (ex.id === exerciseId) {
        return {
          ...ex,
          sets: ex.sets.filter(s => s.id !== setId)
        };
      }
      return ex;
    }));
  };

  const handleUpdateSetField = (exerciseId: string, setId: string, field: "weight" | "reps" | "type", value: any) => {
    setActiveExercises(prev => prev.map(ex => {
      if (ex.id === exerciseId) {
        return {
          ...ex,
          sets: ex.sets.map(s => {
            if (s.id === setId) {
              return { ...s, [field]: value };
            }
            return s;
          })
        };
      }
      return ex;
    }));
  };

  const handleToggleSetComplete = (exerciseId: string, setId: string) => {
    setActiveExercises(prev => prev.map(ex => {
      if (ex.id === exerciseId) {
        return {
          ...ex,
          sets: ex.sets.map(s => {
            if (s.id === setId) {
              const nextDone = !s.done;
              if (nextDone) {
                // Instantly trigger rest timer preset
                handleStartTimer(timerPreset);
              }
              return { ...s, done: nextDone };
            }
            return s;
          })
        };
      }
      return ex;
    }));
  };

  const totalLoggedSets = activeExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedLoggedSets = activeExercises.reduce((acc, ex) => acc + ex.sets.filter(s => s.done).length, 0);
  const completionPercentage = totalLoggedSets > 0 ? Math.round((completedLoggedSets / totalLoggedSets) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Routines & <span className="text-[#E10600]">Set Tracker</span>
          </h2>
          <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
            Build athletic splits, log standard/drop/supersets, and monitor progressive intensity.
          </p>
        </div>

        {/* Dynamic overall progression circle */}
        <div className="flex items-center gap-3 bg-[#F7F7F7] dark:bg-[#141414] px-4 py-2.5 rounded-2xl border border-[#E5E5E5] dark:border-[#303030]">
          <div className="relative w-9 h-9">
            <svg className="w-full h-full" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" className="text-[#E5E5E5] dark:text-[#27272A]" strokeWidth="3" />
              <circle cx="18" cy="18" r="16" fill="none" stroke="#E10600" strokeWidth="3" strokeDasharray="100" strokeDashoffset={100 - completionPercentage} strokeLinecap="round" className="transition-all duration-500" />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono font-black text-[#171717] dark:text-white">{completionPercentage}%</span>
          </div>
          <div>
            <p className="text-[9px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] leading-none">Workout Compliance</p>
            <p className="text-xs font-black text-[#171717] dark:text-white mt-1 leading-none">{completedLoggedSets} / {totalLoggedSets} Sets Done</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT WORKSPACE */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Canonical Program & Split Selector */}
          <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] shadow-xs space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-wider">Programs & Active Day</h3>
              <span className="text-[9px] font-mono font-bold bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 px-2 py-0.5 rounded-full uppercase">Live Synced</span>
            </div>
            
            {/* Program Dropdown / Buttons */}
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {CANONICAL_PROGRAM_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedProgramId(t.id)}
                  className={`w-full p-2.5 rounded-xl text-left border cursor-pointer transition-all ${
                    selectedProgramId === t.id
                      ? "bg-[#E10600] text-white border-[#E10600] shadow-sm"
                      : "bg-white dark:bg-[#1C1C1C] border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/50 text-[#171717] dark:text-[#BDBDBD]"
                  }`}
                >
                  <p className="text-xs font-sans font-black uppercase tracking-wider">{t.name}</p>
                  <p className={`text-[9px] mt-0.5 line-clamp-1 ${selectedProgramId === t.id ? "text-red-100" : "text-[#666666] dark:text-[#BDBDBD]"}`}>{t.desc}</p>
                </button>
              ))}
            </div>

            {/* Single Active Day Stepper */}
            <div className="pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[9px] font-mono font-black uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1.5">Active Program Day:</span>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDayNumber((prev) => (prev <= 1 ? 7 : prev - 1))}
                  className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-[#BDBDBD] hover:bg-[#F7F7F7] dark:hover:bg-[#2A2A2A] cursor-pointer"
                >
                  ← Prev
                </button>
                <span className="px-3 py-1.5 rounded-lg text-xs font-mono font-black bg-[#E10600] text-white shadow-xs tabular-nums">
                  {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(selectedDayNumber - 1) % 7]} · Day {selectedDayNumber}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDayNumber((prev) => (prev >= 7 ? 1 : prev + 1))}
                  className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-[#BDBDBD] hover:bg-[#F7F7F7] dark:hover:bg-[#2A2A2A] cursor-pointer"
                >
                  Next →
                </button>
              </div>
            </div>

            {/* Difficulty Tier Prescriptions */}
            <div className="pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[9px] font-mono font-black uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1.5">Prescribed Tier:</span>
              <div className="grid grid-cols-3 gap-1">
                {(["beginner", "intermediate", "advanced"] as const).map((tier) => (
                  <button
                    key={tier}
                    onClick={() => setSelectedTier(tier)}
                    className={`py-1.5 text-center rounded-lg text-[10px] font-sans font-bold capitalize transition cursor-pointer ${
                      selectedTier === tier
                        ? "bg-[#D4AF37] text-black font-black"
                        : "bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
                    }`}
                  >
                    {tier}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Rest Timer Visual Block */}
          <div className={`p-5 rounded-2xl border transition-all duration-300 relative overflow-hidden ${
            timerDoneFlash 
              ? "bg-[#E10600] text-white border-[#E10600] animate-bounce" 
              : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] shadow-sm"
          }`}>
            <div className="flex items-center justify-between">
              <h3 className={`text-xs font-sans font-black uppercase tracking-wider ${timerDoneFlash ? "text-[var(--text)] dark:text-white" : "text-[#666666] dark:text-[#BDBDBD]"}`}>Rest Interval Timer</h3>
              <Timer className={`w-5 h-5 ${timerDoneFlash ? "text-white animate-spin" : "text-[#E10600]"}`} />
            </div>

            {/* Countdown layout */}
            <div className="py-6 text-center space-y-3">
              <div className={`text-4xl font-mono font-black tracking-tight ${timerDoneFlash ? "text-white" : "text-[#171717] dark:text-white"}`}>
                {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, "0")}
              </div>
              <p className={`text-[9px] font-sans uppercase font-black tracking-widest ${timerDoneFlash ? "text-white/90" : "text-[#666666] dark:text-[#BDBDBD]"}`}>
                {timerActive ? "REST IN PROGRESS - STAY OXYGENATED" : timerDoneFlash ? "REST COMPLETED - BEGIN NEXT SET" : "TIMER IDLE"}
              </p>

              {/* Pre-sets */}
              <div className="flex flex-wrap justify-center gap-1 pt-2">
                {[45, 60, 90, 120, 180].map((sec) => (
                  <button
                    key={sec}
                    onClick={() => handleStartTimer(sec)}
                    className={`px-2 py-1 rounded text-[9px] font-mono font-black uppercase tracking-wider transition cursor-pointer ${
                      timerPreset === sec && !timerDoneFlash
                        ? "bg-[#E10600] text-white"
                        : "bg-white dark:bg-[#1C1C1C] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white border border-[#E5E5E5] dark:border-[#303030]"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              {/* Action buttons */}
              <div className="flex gap-2 justify-center pt-3">
                <button
                  onClick={handleToggleTimer}
                  className="px-4 py-1.5 rounded-lg bg-[#E10600] hover:bg-[#C10500] text-white text-xs font-sans font-extrabold uppercase tracking-wide flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  {timerActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{timerActive ? "Pause" : "Resume"}</span>
                </button>
                <button
                  onClick={handleResetTimer}
                  className="px-4 py-1.5 rounded-lg border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] text-[#666666] dark:text-[#BDBDBD] text-xs font-sans font-extrabold uppercase tracking-wide flex items-center gap-1 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          {/* Progressive Overload Sports Science Coach Advice */}
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-900 dark:text-emerald-200 space-y-2.5">
            <h4 className="text-[10px] font-sans font-black uppercase tracking-wider flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Progressive Overload Coach
            </h4>
            <p className="text-[10px] leading-relaxed font-semibold text-[#171717] dark:text-neutral-200">
              To trigger myofibrillar muscular hypertrophy, you must enforce mechanical tension. Every workout, aim to:
            </p>
            <ul className="list-disc list-inside space-y-1 text-[9px] font-medium leading-relaxed text-[#666666] dark:text-[#BDBDBD]">
              <li>Increase load (weight) by 1-2.5kg once target rep range is conquered.</li>
              <li>Or execute extra reps with identical load (volume expansion).</li>
              <li>Maximize mechanical micro-tears using slow 3s eccentric negatives.</li>
              <li>Log set types correctly: supersets trigger metabolic stress, drop sets maximize motor unit recruitment.</li>
            </ul>
          </div>

        </div>

        {/* RIGHT WORKSPACE */}
        <div className="lg:col-span-8 space-y-6">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-[#E5E5E5] dark:border-[#303030] pb-3">
              <div>
                <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-widest leading-none">Active Routine Matrix</h3>
                <p className="text-[9px] text-[#666666] dark:text-[#BDBDBD] mt-1">Configure logs, modify types, and complete reps below.</p>
              </div>

              <form onSubmit={handleAddCustomExercise} className="flex gap-2 max-w-sm w-full">
                <input
                  type="text"
                  placeholder="Add custom exercise..."
                  value={customExName}
                  onChange={(e) => setCustomExName(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] rounded-lg focus:outline-none focus:border-[#E10600] text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-[#BDBDBD]"
                />
                <button 
                  type="submit"
                  className="px-3.5 py-1.5 bg-[#E10600] hover:bg-[#C10500] text-white text-[10px] font-black uppercase rounded-lg cursor-pointer shrink-0 transition"
                >
                  Add Ex
                </button>
              </form>
            </div>

            <div className="space-y-4">
              {activeExercises.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-dashed border-[#E5E5E5] dark:border-[#303030] text-center space-y-2">
                  <Dumbbell className="w-8 h-8 text-[#666666] dark:text-[#BDBDBD] mx-auto" />
                  <h4 className="text-xs font-black uppercase text-[#171717] dark:text-white">No Prescribed Drills For Day {selectedDayNumber} ({selectedTier})</h4>
                  <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] max-w-sm mx-auto">
                    Custom drills added, reordered, or configured by the admin in the Program Schedule Architect & 7-Day Split Manager manifest here automatically for athletes.
                  </p>
                </div>
              ) : (
                activeExercises.map((ex, exIdx) => (
                  <div key={ex.id} className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-3 shadow-2xs">
                    <div className="flex justify-between items-center gap-4">
                      <div className="flex items-center gap-2.5">
                        <span className="w-5 h-5 rounded-md bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center text-[10px] font-mono font-black text-[#171717] dark:text-[#BDBDBD] shrink-0">
                          {exIdx + 1}
                        </span>
                        <UnifiedExerciseMedia
                          exerciseName={ex.name}
                          mediaUrl={ex.gifUrl}
                          className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-black"
                          fallbackType="dumbbell"
                        />
                        <div>
                          <h4 className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">
                            {ex.name}
                          </h4>
                          {ex.targetMuscles && (
                            <span className="text-[9px] font-mono font-bold text-[#E10600]">
                              {Array.isArray(ex.targetMuscles) ? ex.targetMuscles.join(", ") : ex.targetMuscles}
                            </span>
                          )}
                        </div>
                      </div>

                    <button
                      onClick={() => handleAddSet(ex.id)}
                      className="flex items-center gap-1 text-[9px] font-sans font-black uppercase tracking-wider text-[#E10600] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Set</span>
                    </button>
                  </div>

                  {ex.sets.length === 0 ? (
                    <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] italic py-2 text-center">No sets added to this exercise. Add a set using the option above.</p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-12 gap-2 text-[8px] font-mono font-black uppercase text-[#666666] dark:text-[#BDBDBD] px-3">
                        <div className="col-span-2">SET</div>
                        <div className="col-span-3">TYPE</div>
                        <div className="col-span-3">WEIGHT (KG)</div>
                        <div className="col-span-2">REPS</div>
                        <div className="col-span-2 text-right">STATUS</div>
                      </div>

                      {ex.sets.map((set, setIdx) => (
                        <div 
                          key={set.id}
                          className={`grid grid-cols-12 gap-2 items-center p-2 rounded-xl border transition-colors ${
                            set.done 
                              ? "bg-emerald-500/10 border-emerald-500/25" 
                              : "bg-white dark:bg-[#1C1C1C] border-[#E5E5E5] dark:border-[#303030]"
                          }`}
                        >
                          <div className="col-span-2 flex items-center gap-1.5">
                            <span className="text-[10px] font-mono font-bold text-[#171717] dark:text-[#BDBDBD]">
                              #{setIdx + 1}
                            </span>
                            <button
                              onClick={() => handleRemoveSet(ex.id, set.id)}
                              className="text-[#666666] dark:text-[#BDBDBD] hover:text-[#E10600] transition cursor-pointer"
                              title="Delete set"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="col-span-3">
                            <select
                              value={set.type}
                              onChange={(e) => handleUpdateSetField(ex.id, set.id, "type", e.target.value)}
                              disabled={set.done}
                              className="w-full text-[9px] font-mono font-bold p-1 bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white rounded focus:outline-none focus:border-[#E10600]"
                            >
                              <option value="Standard">Standard</option>
                              <option value="Superset">Superset</option>
                              <option value="Drop Set">Drop Set</option>
                            </select>
                          </div>

                          <div className="col-span-3 relative">
                            <input
                              type="number"
                              value={set.weight}
                              onChange={(e) => handleUpdateSetField(ex.id, set.id, "weight", parseFloat(e.target.value) || 0)}
                              disabled={set.done}
                              className="w-full text-[10px] font-mono font-bold p-1 pr-4 bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white rounded focus:outline-none focus:border-[#E10600] text-center"
                            />
                            <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[8px] text-[#666666] dark:text-[#BDBDBD]">kg</span>
                          </div>

                          <div className="col-span-2">
                            <input
                              type="number"
                              value={set.reps}
                              onChange={(e) => handleUpdateSetField(ex.id, set.id, "reps", parseInt(e.target.value) || 0)}
                              disabled={set.done}
                              className="w-full text-[10px] font-mono font-bold p-1 bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white rounded focus:outline-none focus:border-[#E10600] text-center"
                            />
                          </div>

                          <div className="col-span-2 text-right">
                            <button
                              onClick={() => handleToggleSetComplete(ex.id, set.id)}
                              className={`p-1 px-2.5 rounded text-[8px] font-sans font-black uppercase tracking-wider transition cursor-pointer border ${
                                set.done
                                  ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                                  : "bg-[#F7F7F7] dark:bg-[#0A0A0A] border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white hover:bg-[#E5E5E5] dark:hover:bg-[#2A2A2A]"
                              }`}
                            >
                              {set.done ? "Logged" : "Log"}
                            </button>
                          </div>

                        </div>
                      ))}
                    </div>
                  )}

                </div>
              )))}
            </div>

          </div>

        </div>

      </div>
    </div>
  );
}

// ==========================================
// 1. WEEKLY REPORTS (PREMIUM AUDITS) SUBVIEW
// ==========================================
function WeeklyReportsView({ reports, onGenerate }: { reports: any[]; onGenerate: () => Promise<void> }) {
  const { user } = useApp();
  const [generating, setGenerating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await onGenerate();
    } catch (err: any) {
      setError(err.message || "Failed to trigger report. Verify you have logged workouts or weights.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-[#E5E5E5] dark:border-[#303030] pb-5">
        <div>
          <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Weekly Performance <span className="text-[#E10600]">Audits</span>
          </h2>
          <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
            Generate and browse your comprehensive multi-check biometrics and activity audits.
          </p>
        </div>
        
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="flex items-center gap-2 bg-[#E10600] hover:bg-[#C10500] disabled:bg-neutral-500 text-white px-5 py-3 rounded-xl text-xs font-sans font-extrabold uppercase tracking-wider cursor-pointer shadow-md transition-all active:scale-95 shrink-0"
        >
          {generating ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Generating Audit...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Generate Weekly Audit
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#E10600]/10 text-[#E10600] dark:text-[#FF8A80] border border-[#E10600]/35 flex items-center gap-3 text-xs font-bold leading-relaxed">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {reports.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-[#F7F7F7] dark:bg-[#141414] border border-dashed border-[#E5E5E5] dark:border-[#303030]">
          <Award className="w-12 h-12 text-[#666666] dark:text-[#BDBDBD] mx-auto mb-4" />
          <h3 className="text-sm font-sans font-extrabold text-[#171717] dark:text-white uppercase tracking-tight">No Biometric Audits Available</h3>
          <p className="text-xs text-[#666666] dark:text-[#BDBDBD] max-w-md mx-auto mt-2 leading-relaxed">
            Generate your first official Weekly Performance Report using the button above to aggregate all your logged exercises, sets, reps, and biometric changes.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => {
            const isExpanded = expandedId === report.id;
            return (
              <div 
                key={report.id}
                className="rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] shadow-sm overflow-hidden"
              >
                <div 
                  onClick={() => setExpandedId(isExpanded ? null : report.id)}
                  className="p-5 flex items-center justify-between cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-extrabold text-[#171717] dark:text-white font-sans leading-snug pr-4">
                      {report.subject}
                    </h3>
                    <div className="flex items-center gap-3 text-[10px] text-[#666666] dark:text-[#BDBDBD] font-bold">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatLocalDate(report.sentAt, user?.timeZone, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                      <span>•</span>
                      <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 px-1.5 py-0.5 rounded uppercase font-bold text-[8px] tracking-wide">
                        Verified Audit
                      </span>
                    </div>
                  </div>
                  <button className="p-1.5 rounded-full bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white transition">
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>

                {isExpanded && (
                  <div className="p-6 border-t border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] text-xs text-[#171717] dark:text-neutral-200 leading-relaxed font-sans space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] w-full">
                      <div>
                        <p className="text-[9px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider">Exercises Logged</p>
                        <p className="text-base font-black mt-1 text-[#171717] dark:text-white font-sans">{report.totalWorkouts || 0} Sets</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider">Est. Active Time</p>
                        <p className="text-base font-black mt-1 text-[#171717] dark:text-white font-sans">{report.totalWorkoutTimeMinutes || 0} Min</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider">Milestones Met</p>
                        <p className="text-base font-black mt-1 text-[#171717] dark:text-white font-sans">{report.milestones?.length || 0} Achieved</p>
                      </div>
                      <div>
                        <p className="text-[9px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider">Audit Frequency</p>
                        <p className="text-base font-black mt-1 text-[#E10600] font-sans">Weekly</p>
                      </div>
                    </div>

                    {report.milestones && report.milestones.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10px] font-sans font-black text-[#666666] dark:text-[#BDBDBD] uppercase tracking-widest">Achieved Progress Milestones</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {report.milestones.map((m: string, idx: number) => (
                            <div key={idx} className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <span className="font-extrabold text-[11px] leading-tight font-sans">{m}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="prose max-w-none text-[#171717] dark:text-[#BDBDBD] bg-[#F7F7F7] dark:bg-[#141414] p-6 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] shadow-inner font-sans leading-relaxed text-[11px] whitespace-pre-wrap">
                      {report.reportContent}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==========================================
// 2. DAILY HABIT TRACKER SUBVIEW
// ==========================================
function HabitTrackerView() {
  const { user } = useApp();
  const buildDefaultHabits = () => [
    { id: "hydration", name: "Lemon & Cucumber Hydration Protocol", desc: "Consumed at least 8 glasses of cucumber/lemon ambient water", done: false },
    { id: "protein", name: "Lean Protein Target", desc: "Secure 1.6g to 2.2g of high quality protein per kg of body weight", done: false },
    { id: "sleep", name: "8 Hours Growth Sleep", desc: "Optimal sleep hygiene for nocturnal growth hormone release", done: false },
    { id: "core", name: "Daily Core Conditioning", desc: "Completed 5-10 minute specialized kinetic abdominal strengthening", done: false },
    { id: "mobility", name: "Post-Workout Eccentric Stretch", desc: "3-5 sets of passive active stretch to release tissue micro-tears", done: false }
  ];
  const [habits, setHabits] = useState<Array<{ id: string; name: string; desc: string; done: boolean }>>(buildDefaultHabits);

  const [history, setHistory] = useState<Record<string, number>>({});
  const todayStr = useLocalDateKey(user?.timeZone);

  useEffect(() => {
    const savedHabits = localStorage.getItem(`alexfit_habits_status_${todayStr}`);
    if (savedHabits) {
      try {
        setHabits(JSON.parse(savedHabits));
      } catch (e) {
        setHabits(buildDefaultHabits());
      }
    } else {
      setHabits(buildDefaultHabits());
    }
    const savedHistory = localStorage.getItem("alexfit_habits_streak");
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch (e) {}
    }
  }, [todayStr]);

  const handleToggleHabit = (id: string) => {
    const updated = habits.map(h => {
      if (h.id === id) return { ...h, done: !h.done };
      return h;
    });
    setHabits(updated);
    localStorage.setItem(`alexfit_habits_status_${todayStr}`, JSON.stringify(updated));

    const completedCount = updated.filter(h => h.done).length;
    const nextHistory = { ...history, [todayStr]: completedCount };
    setHistory(nextHistory);
    localStorage.setItem("alexfit_habits_streak", JSON.stringify(nextHistory));
  };

  const streakDays = Object.keys(history).filter(k => history[k] >= 3).length;

  return (
    <div className="space-y-6 text-left">
      <PageHero
        title="Daily Athletic Habits"
        subtitle="Bulletproof Compliance Engine"
        description="Build bulletproof athletic compliance and support testosterone or physical transformation goals by logging your priority baseline daily behaviors."
        imageUrl="https://cdn.prod.website-files.com/61f6a1f670934ed39d548853/64aa696d1c7d8e5587a8cfa1_The%20Bodybuilders.webp"
        category="ATHLETIC COMPLIANCE"
      />

      <div className="flex justify-between items-center bg-[#F7F7F7] dark:bg-[#141414] px-5 py-4 rounded-2xl border border-[#E5E5E5] dark:border-[#303030]">
        <div className="text-left">
          <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white font-sans">
            Streak Checkpoint · {habits.filter((h) => h.done).length}/{habits.length} completed
          </h3>
          <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] font-medium">
            Complete 3 of 5 daily habits to retain your active streak.
          </p>
        </div>
        <div className="bg-[#D4AF37]/15 text-[#B38B1E] dark:text-[#F4D06F] px-4 py-2.5 rounded-2xl border border-[#D4AF37]/30 flex items-center gap-2">
          <Flame className="w-5 h-5 fill-[#D4AF37]/20 shrink-0 animate-pulse text-[#D4AF37]" />
          <div className="text-left">
            <p className="text-[8px] font-mono uppercase text-[#D4AF37] leading-none">Compliance Streak</p>
            <p className="text-xs font-black mt-1 leading-none">{streakDays} Active Days</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
        <div className="md:col-span-3 space-y-3.5">
          {habits.map((habit) => (
            <div 
              key={habit.id}
              onClick={() => handleToggleHabit(habit.id)}
              className={`p-4 border rounded-2xl cursor-pointer transition flex items-start gap-4 select-none ${
                habit.done 
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                  : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white hover:border-[#D4AF37]/50"
              }`}
            >
              <div className="mt-0.5">
                {habit.done ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <div className="w-5 h-5 rounded-full border border-[#666666] dark:border-[#BDBDBD]" />
                )}
              </div>
              <div className="flex-1 space-y-0.5 min-w-0">
                <h4 className="text-xs font-sans font-black uppercase tracking-wide leading-snug">{habit.name}</h4>
                <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed font-semibold">{habit.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="md:col-span-2 space-y-4">
          <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-3.5">
            <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-wider">Compliance Rules</h3>
            <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed font-medium">
              We enforce strict metabolic and tissue compliance protocols. Completing at least <span className="font-bold text-[#171717] dark:text-white">3 of 5 baseline habits</span> secures your day's verified active streak checkpoint.
            </p>
            <div className="p-3 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/25 text-[#B38B1E] dark:text-[#F4D06F] text-[9px] leading-relaxed font-sans font-semibold">
              ⭐ Habit tracking resets every midnight according to active system clocks. Maintain your compliance!
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 3. DAILY CALIBRATION DESK (LIVE DESK)
// ==========================================
function CalibrationDeskView() {
  return <DailyCalibrationDesk />;
}

// ==========================================
// 4. ALEX FITNESS HUB HANDBOOK SUBVIEW
// ==========================================
function HandbookView() {
  const [selectedSection, setSelectedSection] = useState<string | null>(null);

  const sections = [
    {
      id: "eccentric",
      title: "Eccentric Overload & Hypertrophy",
      category: "BIOMECHANICS",
      summary: "Optimize micro-tears and muscle tissue recovery with 3-second negative pacing.",
      content: `Eccentric training focuses on decelerating or lowering a load. Research indicates that the eccentric phase of a contraction triggers substantially higher levels of mechanical tension and muscular micro-tears than the concentric (lifting) phase.

HOW TO APPLY ECCENTRIC OVERLOAD:
1. PACE THE NEGATIVE: On movements like the Barbell Bench Press or Squat, lower the barbell over a strict 3-second countdown.
2. CONTROL THE STRETCH: Do not bounce the weight off your chest or joint ligaments. Pause for 0.5 seconds at the absolute peak stretch to dissipate kinetic elasticity.
3. EXPLODE UPWARDS: Complete the concentric lifting movement with maximum biomechanical acceleration.

By enforcing strict eccentric negative tracking, athlete muscle spindles register up to 14% higher myofibrillar protein synthesis triggers over typical rapid pacing splits.`
    },
    {
      id: "overload",
      title: "The Law of Progressive Tension",
      category: "METHODOLOGY",
      summary: "The definitive formula for steady muscle and athletic power growth over time.",
      content: `The human muscular skeletal structure will only adapt and undergo cellular growth when subjected to a stimulus greater than what it has previously experienced. This is the physiological Law of Progressive Overload.

METHODS OF ENFORCING PROGRESSIVE OVERLOAD:
- ABSOLUTE LOAD: Increase the resistance (adding 1.25kg to 2.5kg to the barbell).
- REPETITIVE VOLUME: Execute additional repetitions with identical resistance.
- WORK DENSITY: Reduce rest interval periods (resting 90s instead of 120s between identical sets).
- CONTRACTION DENSITY: Introduce specialized sets like supersets (completing back-to-back muscle antagonists) and drop sets (reducing load instantly after failure to extend the effective hypertrophy window).

Ensure you track every single set, rep, and load. Never train blindly. A standardized log is your primary weapon for biological recomposition.`
    },
    {
      id: "recovery",
      title: "Sleep Hygiene & Growth Hormones",
      category: "RECOVERY SCIENCE",
      summary: "Maximize deep sleep cycles to promote natural muscle recovery.",
      content: `While mechanical overload triggers muscle tissue breakdown, physical growth occurs exclusively during systemic rest. The primary nocturnal growth hormone release spikes during deep non-rapid eye movement (NREM) sleep.

GROWTH REST PROTOCOLS:
1. TEMPERATURE CALIBRATION: Keep your bedroom environment cool (between 16-19°C) to facilitate core metabolic drop.
2. CIRCADIAN BLUE-LIGHT BLOCKING: Disengage from high-intensity digital screens (phones, TVs) at least 60 minutes prior to sleep.
3. GLYCOGEN RE-SYNTHESIS: Ensure optimal post-workout cellular hydration with minerals to prevent overnight cellular dehydration and cramping.`
    }
  ];

  const activeSec = sections.find(s => s.id === selectedSection) || null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Sports Science <span className="text-[#E10600]">Handbook</span>
        </h2>
        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
          Review elite-level biomechanical research, progressive intensity guidelines, and sleep protocols.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-3.5">
          {sections.map((sec) => (
            <div 
              key={sec.id}
              onClick={() => setSelectedSection(sec.id)}
              className={`p-4 border rounded-2xl cursor-pointer transition flex flex-col justify-between ${
                selectedSection === sec.id 
                  ? "bg-[#E10600] border-[#E10600] text-white"
                  : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/50 text-[#171717] dark:text-white"
              }`}
            >
              <div>
                <span className={`text-[8px] font-mono font-black uppercase tracking-wider ${selectedSection === sec.id ? "text-red-100" : "text-[#B38B1E] dark:text-[#D4AF37]"}`}>{sec.category}</span>
                <h4 className="text-xs font-sans font-black uppercase mt-1 leading-snug">{sec.title}</h4>
                <p className={`text-[10px] mt-1 leading-relaxed ${selectedSection === sec.id ? "text-red-50" : "text-[#666666] dark:text-[#BDBDBD]"}`}>
                  {sec.summary}
                </p>
              </div>
              <div className="mt-3.5 flex justify-end">
                <ChevronRight className="w-4 h-4" />
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-6 min-h-[400px]">
          {activeSec ? (
            <div className="space-y-4 animate-fade-in">
              <span className="text-[8px] font-mono font-black uppercase bg-[#E10600] text-white px-2 py-0.5 rounded tracking-widest">{activeSec.category}</span>
              <h3 className="text-base font-sans font-black uppercase text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-[#303030] pb-3 leading-snug">
                {activeSec.title}
              </h3>
              
              <div className="text-xs text-[#171717] dark:text-[#BDBDBD] leading-relaxed whitespace-pre-wrap font-sans">
                {activeSec.content}
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 py-20 text-[#666666] dark:text-[#BDBDBD]">
              <BookOpen className="w-12 h-12 text-[#666666] dark:text-[#BDBDBD] mb-3" />
              <p className="text-xs font-sans font-extrabold uppercase tracking-wider text-[#171717] dark:text-white">Awaiting Handbook Selection</p>
              <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] max-w-xs mt-1.5 leading-relaxed font-medium">
                Select one of our premium sports science handbooks from the left menu index to review the scientific guidelines in our dynamic reader pane.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 5. WEIGHT TRAJECTORY INDEX SUBVIEW
// ==========================================
function TrajectoryView({ 
  logs, 
  onLog, 
  userWeight 
}: { 
  logs: any[]; 
  onLog: (w: number, bf?: number) => Promise<void>; 
  userWeight: number;
}) {
  const [newWeight, setNewWeight] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeightError(null);
    const parsed = parseFloat(newWeight);
    if (isNaN(parsed) || parsed <= 30 || parsed >= 250) {
      setWeightError("Please specify a valid biometric weight value (30kg - 250kg).");
      return;
    }

    setSubmitting(true);
    try {
      await onLog(parsed);
      setNewWeight("");
    } catch (err) {
      console.warn("Could not submit weight log:", err);
      setWeightError("Could not save weight checkpoint. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const displayLogs = logs.slice(-6);
  const minW = displayLogs.length > 0 ? Math.min(...displayLogs.map(l => l.weight)) - 1 : 70;
  const maxW = displayLogs.length > 0 ? Math.max(...displayLogs.map(l => l.weight)) + 1 : 90;
  const diffW = maxW - minW || 1;

  const width = 480;
  const height = 180;
  const padding = 25;

  const points = displayLogs.map((l, i) => {
    const x = padding + (i / (displayLogs.length - 1 || 1)) * (width - 2 * padding);
    const y = height - padding - ((l.weight - minW) / diffW) * (height - 2 * padding);
    return { x, y, weight: l.weight, date: l.date };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(" ");
  const areaPath = points.length > 0 
    ? `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z` 
    : "";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-sans font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Weight Trajectory <span className="text-[#E10600]">Index</span>
        </h2>
        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
          Monitor biometric weight fluctuations, target recomposition slopes, and log body checkpoints.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
          <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-wider">Visual Trajectory Trend (Last 6 Checkpoints)</h3>
          
          {displayLogs.length > 1 ? (
            <div className="relative w-full overflow-hidden">
              <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto text-[#E5E5E5] dark:text-[#303030] overflow-visible">
                {[0, 0.25, 0.5, 0.75, 1].map((val, idx) => {
                  const y = padding + val * (height - 2 * padding);
                  const wVal = (maxW - val * diffW).toFixed(1);
                  return (
                    <g key={idx}>
                      <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 3" />
                      <text x={padding - 5} y={y + 3} textAnchor="end" className="text-[8px] font-mono font-bold fill-[#666666] dark:fill-[#BDBDBD]">{wVal}</text>
                    </g>
                  );
                })}

                <path d={areaPath} fill="url(#gradArea)" />
                <path d={linePath} fill="none" stroke="#E10600" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

                {points.map((p, idx) => (
                  <g key={idx} className="group cursor-pointer">
                    <circle cx={p.x} cy={p.y} r="4" fill="#E10600" stroke="white" strokeWidth="1.5" />
                    <text x={p.x} y={p.y - 8} textAnchor="middle" className="text-[8px] font-mono font-black fill-[#171717] dark:fill-white">{p.weight}kg</text>
                  </g>
                ))}

                <defs>
                  <linearGradient id="gradArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E10600" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#E10600" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          ) : (
            <div className="py-12 text-center text-[#666666] dark:text-[#BDBDBD] border border-dashed border-[#E5E5E5] dark:border-[#303030] rounded-xl">
              <Scale className="w-8 h-8 text-[#666666] dark:text-[#BDBDBD] mx-auto mb-2" />
              <p className="text-[10px] font-sans font-bold uppercase tracking-wider text-[#171717] dark:text-white">Awaiting biometric data points</p>
              <p className="text-[9px] text-[#666666] dark:text-[#BDBDBD] max-w-xs mx-auto mt-1 leading-relaxed font-medium">Log at least 2 checkpoints using the form to map a visual weight trajectory slope graph.</p>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
            <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-wider">Log Weight Checkpoint</h3>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-[9px] font-mono font-black text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider mb-1.5">Weight (kilograms)</label>
                <div className="relative">
                  <input 
                    type="number" 
                    step="0.1"
                    required
                    value={newWeight}
                    onChange={(e) => setNewWeight(e.target.value)}
                    placeholder="e.g. 79.5"
                    className="w-full p-3 border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#0A0A0A] rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-[#E10600] text-[#171717] dark:text-white"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-black text-[#666666] dark:text-[#BDBDBD] uppercase">KG</span>
                </div>
              </div>

              {weightError && (
                <p className="text-[11px] font-semibold text-[#E10600] dark:text-[#FF8A80] bg-[#E10600]/10 border border-[#E10600]/35 rounded-lg px-2.5 py-1.5">
                  {weightError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#E10600] hover:bg-[#C10500] disabled:bg-neutral-500 text-white font-sans font-extrabold uppercase text-[10px] tracking-wider py-3.5 rounded-xl cursor-pointer shadow-md transition-all active:scale-95 text-center flex items-center justify-center gap-2"
              >
                {submitting ? "Saving checkpoint..." : "Save Biometric Checkpoint"}
              </button>
            </form>
          </div>

          <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-3.5 max-h-56 overflow-y-auto">
            <h3 className="text-xs font-sans font-black text-[#B38B1E] dark:text-[#D4AF37] uppercase tracking-wider">Historical Checkpoints</h3>
            <div className="space-y-2">
              {logs.length === 0 ? (
                <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] font-medium">No biometric weights logged yet.</p>
              ) : (
                [...logs].reverse().map((log) => (
                  <div key={log.id || log.date} className="flex justify-between items-center text-[11px] font-bold border-b border-[#E5E5E5] dark:border-[#303030] pb-2">
                    <span className="text-[#666666] dark:text-[#BDBDBD] font-mono">{log.date}</span>
                    <span className="font-mono text-[#171717] dark:text-white">{log.weight} kg</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
