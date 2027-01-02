import React, { useEffect, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import {
  AtSign,
  Award,
  Bell,
  Bookmark,
  Camera,
  Check,
  ChevronRight,
  Crown,
  FileText,
  LogOut,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  User as UserIcon,
  Users
} from "lucide-react";
import { useApp, checkIsUserPremium, isEmailAdmin } from "../context/AppContext";
import { hasPaidAccess } from "../utils/accessControl";
import { db, isMockFirebase } from "../lib/firebase";
import { compressAndUploadAvatar } from "../utils/avatarUpload";
import { isCapacitorNative } from "../platform/apiClient";
import { captureNativePhoto } from "../platform/nativeMedia";
import { CameraCaptureModal } from "./CameraCaptureModal";
import { GymPageBackdrop } from "./GymBackgroundStage";
import ThemeModeSelector from "./ThemeModeSelector";
import PWAInstallButton from "./PWAInstallButton";
import StrengthProfileSection from "./strength/StrengthProfileSection";
import InjuryMemoryConsentCard from "./coach/InjuryMemoryConsentCard";
import { formatAthleteHandle, sanitizeUsernameInput, validateUsername } from "../utils/username";
import { CORE_PROGRAM_CATALOG_UI, getCoreProgramCatalogEntry, getProgramFallbackArtwork, normalizeProgramCatalogKey } from "../constants/programCatalog";
import { isAudienceVisibleToUser, normalizeUserGender, resolveItemAudience } from "../utils/audienceFilter";
import ChallengePlanWizardModal from "./ChallengePlanWizardModal";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import {
  DAILY_PROGRESS_UPDATED_EVENT,
  dispatchDailyProgressUpdated,
  getUnifiedDailySnapshot,
  resolveCanonicalWeightKg
} from "../utils/dailyProgressSourceOfTruth";
import { readLocalNutritionEntries } from "../services/nutritionService";
import { TikTokProfileSection } from "./social/UserSocialProfileModal";

interface ProfileViewProps {
  setView: (view: string) => void;
}

export default function ProfileView({ setView }: ProfileViewProps) {
  const {
    user,
    logout,
    resetAllSettings,
    updateProfileDetails,
    updateProfilePicture,
    programProgress,
    activeProgramId,
    setActiveTrainingProgram,
    activityLogs,
    weightLogs
  } = useApp();
  const [showPlanWizard, setShowPlanWizard] = useState(false);
  const [progressTick, setProgressTick] = useState(0);

  useEffect(() => {
    const bump = () => setProgressTick((n) => n + 1);
    window.addEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
    return () => window.removeEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
  }, []);

  const isPremium = checkIsUserPremium(user);
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [assignedCoach, setAssignedCoach] = useState<string | null>(null);

  const [usernameInput, setUsernameInput] = useState<string>(() => user?.username || "");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const canonicalWeight = resolveCanonicalWeightKg(
    user,
    weightLogs,
    readLocalNutritionEntries(user?.uid || "guest")
  ) ?? (user?.weight ? Number(user.weight) : null);
  const [weight, setWeight] = useState<string>(() => (canonicalWeight ? String(canonicalWeight) : ""));
  const [height, setHeight] = useState<string>(() => (user?.height ? String(user.height) : ""));
  const [gender, setGender] = useState<string>(() => normalizeUserGender(user?.gender || user?.workoutTrack || ""));
  const [fitnessGoals, setFitnessGoals] = useState<string>(() => user?.fitnessGoals || "");
  const [savingStats, setSavingStats] = useState(false);
  const [statsNotice, setStatsNotice] = useState<string | null>(null);

  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    setUsernameInput(user?.username || "");
    const cWeight = resolveCanonicalWeightKg(
      user,
      weightLogs,
      readLocalNutritionEntries(user?.uid || "guest")
    ) ?? (user?.weight ? Number(user.weight) : null);
    setWeight(cWeight ? String(cWeight) : "");
    setHeight(user?.height ? String(user.height) : "");
    setGender(normalizeUserGender(user?.gender || user?.workoutTrack || ""));
    setFitnessGoals(user?.fitnessGoals || "");
  }, [user?.username, user?.weight, user?.height, user?.gender, user?.workoutTrack, user?.fitnessGoals, weightLogs]);

  useEffect(() => {
    let active = true;
    const loadCoach = async () => {
      if (!user?.uid) return;
      try {
        const cached = localStorage.getItem(`premium_90_day_challenge_${user.uid}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.assignedCoach && active) {
            setAssignedCoach(String(parsed.assignedCoach));
          }
        }
      } catch {
        // ignore storage errors
      }
      if (!isMockFirebase) {
        try {
          const snap = await getDoc(doc(db, "user_premium_challenges", user.uid));
          if (snap.exists() && active) {
            const data = snap.data() as Record<string, unknown>;
            if (typeof data.assignedCoach === "string" && data.assignedCoach.trim()) {
              setAssignedCoach(data.assignedCoach.trim());
            }
          }
        } catch {
          // ignore network errors
        }
      }
    };
    void loadCoach();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  if (!user) {
    return (
      <div className="min-h-screen w-full max-w-xl mx-auto px-4 py-12 flex flex-col items-center justify-center text-center space-y-5">
        <GymPageBackdrop tone="adaptive" />
        <div className="w-16 h-16 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center shadow-sm">
          <UserIcon className="w-8 h-8 text-[#E10600]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Athlete Profile
          </h1>
          <p className="text-sm text-[#666666] dark:text-[#BDBDBD]">
            Sign in to view your profile, membership status, assigned coach, and preferences.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setView("login")}
          className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer shadow-sm"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const handleAvatarButtonClick = async () => {
    setPhotoError(null);
    if (!isCapacitorNative()) {
      setShowCameraModal(true);
      return;
    }
    try {
      setPhotoUploading(true);
      const captured = await captureNativePhoto("gallery", "avatar");
      if (!captured) return;
      const { url } = await compressAndUploadAvatar(captured.file, user.uid);
      if (url) {
        await updateProfilePicture(url);
      }
    } catch (err: any) {
      setPhotoError(err?.message || "Could not update profile photo.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    setPhotoUploading(true);
    try {
      const { url } = await compressAndUploadAvatar(file, user.uid);
      if (url) {
        await updateProfilePicture(url);
      }
    } catch (err: any) {
      setPhotoError(err?.message || "Failed to upload photo.");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSaveStats = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedHandle = sanitizeUsernameInput(usernameInput).trim();
    if (cleanedHandle) {
      const err = validateUsername(cleanedHandle);
      if (err) {
        setUsernameError(err);
        return;
      }
    }
    setUsernameError(null);
    setSavingStats(true);
    setStatsNotice(null);
    try {
      await updateProfileDetails({
        ...(cleanedHandle
          ? { username: cleanedHandle, usernameLower: cleanedHandle.toLowerCase() }
          : {}),
        weight: weight ? parseFloat(weight) : undefined,
        height: height ? parseFloat(height) : undefined,
        gender: normalizeUserGender(gender) || undefined,
        workoutTrack:
          normalizeUserGender(gender) === "Female"
            ? "female"
            : normalizeUserGender(gender) === "Male"
            ? "male"
            : undefined,
        fitnessGoals: fitnessGoals.trim() || undefined
      });
      dispatchDailyProgressUpdated();
      setStatsNotice("Personal profile details saved.");
      window.setTimeout(() => setStatsNotice(null), 3000);
    } catch {
      setStatsNotice("Could not save details right now. Please try again.");
    } finally {
      setSavingStats(false);
    }
  };

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await resetAllSettings();
      setShowResetConfirm(false);
    } finally {
      setIsResetting(false);
    }
  };

  const activeProgramsCount = Object.values(programProgress || {}).filter(
    (p) => p && (p.enrolled || p.hasJoined || (p.completedWorkoutIds?.length || 0) > 0)
  ).length;

  const unifiedSnapshot = getUnifiedDailySnapshot({
    user,
    activityLogs,
    weightLogs,
    programProgress,
    activeProgramId,
    isPaidMember: isPremium
  });
  void progressTick;

  const weightNum = parseFloat(weight) || unifiedSnapshot.currentWeightKg || 0;
  const heightNum = parseFloat(height);
  const bmi =
    weightNum > 0 && heightNum > 0
      ? (weightNum / Math.pow(heightNum / 100, 2)).toFixed(1)
      : null;

  return (
    <div className="min-h-screen w-full max-w-5xl mx-auto px-4 py-4 space-y-3 text-[var(--text)] dark:text-white bg-[var(--background)] dark:bg-[#050505] transition-colors">
      <GymPageBackdrop tone="obsidian" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Profile Header Card */}
      <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Athlete"}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-[#E10600]"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#E10600] text-white flex items-center justify-center text-xl font-black uppercase">
                  {(user.displayName || user.email || "A").charAt(0)}
                </div>
              )}
              <button
                type="button"
                onClick={handleAvatarButtonClick}
                disabled={photoUploading}
                aria-label="Update profile photo"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-white/20 text-[var(--text)] dark:text-white hover:border-[#E10600] flex items-center justify-center shadow-md cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#E10600]" />
              </button>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white truncate">
                  {formatAthleteHandle(user, "Athlete Profile")}
                </h1>
                {hasPaidAccess(user) && (
                  <span className="inline-flex items-center gap-1 h-[24px] px-2 text-[11px] font-bold leading-none whitespace-nowrap shrink-0 rounded-full bg-[#D4AF37]/15 text-[#F4D06F] border border-[#D4AF37]/40">
                    <Crown className="w-3 h-3 text-[#D4AF37]" />
                    Premium
                  </span>
                )}
              </div>
              {user.username && user.displayName && (
                <p className="text-xs font-semibold text-white/80 truncate">
                  {user.displayName}
                </p>
              )}
              <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={() => setView("pricing")}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer transition ${
                isPremium
                  ? "bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white hover:border-[#D4AF37]"
                  : "bg-[#E10600] hover:bg-[#B80500] text-white"
              }`}
            >
              {isPremium ? "Membership" : "Upgrade"}
            </button>
          </div>
        </div>

        {photoError && (
          <p className="mt-3 text-xs font-semibold text-[#E10600]">{photoError}</p>
        )}

        {/* Unified Real Stats Strip (Matches Home, Workouts, Nutrition & Progress) */}
        <div className="mt-5 pt-4 border-t border-[var(--line)] grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
            <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
              Streak
            </span>
            <span className="text-lg font-black text-[var(--fg)] tabular-nums">
              {unifiedSnapshot.streakDays}d
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
            <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
              Plan Done
            </span>
            <span className="text-lg font-black text-[var(--fg)] tabular-nums">
              {unifiedSnapshot.activePlanPct}%
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
            <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
              {unifiedSnapshot.currentWeightKg ? "Weight" : "BMI"}
            </span>
            <span className="text-lg font-black text-[var(--fg)] tabular-nums">
              {unifiedSnapshot.currentWeightKg ? `${unifiedSnapshot.currentWeightKg} kg` : bmi || "—"}
            </span>
          </div>
        </div>
      </section>

      {/* TikTok-Style Social Profile Grid: Following / Followers / Posts / Saved */}
      <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
            Your Feed Profile
          </h2>
          <button
            type="button"
            onClick={() => setView("home")}
            className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
          >
            Open Feed
          </button>
        </div>
        <TikTokProfileSection
          targetUserId={user.uid}
          currentUserId={user.uid}
          initialProfile={{
            displayName: user.displayName || user.username || "Athlete",
            username: user.username,
            photoURL: user.photoURL,
            primaryGoal: user.fitnessGoals,
          }}
          showHeaderIdentity={false}
        />
      </section>

      {/* Personal Stats & Assigned Coach */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSaveStats}
          className="lg:col-span-2 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-[#303030]">
            <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Identity, Biometrics &amp; Goals
            </h2>
            {statsNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" /> {statsNotice}
              </span>
            )}
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block mb-1.5">
              Athlete Handle (@username)
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-mono font-black text-[#E10600]">
                <AtSign className="w-4 h-4" />
              </span>
              <input
                type="text"
                maxLength={20}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={usernameInput}
                onChange={(e) => {
                  const clean = sanitizeUsernameInput(e.target.value);
                  setUsernameInput(clean);
                  if (usernameError) setUsernameError(validateUsername(clean));
                }}
                placeholder="alex.athlete"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm font-mono text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>
            {usernameError && (
              <p className="text-xs font-bold text-[#E10600] mt-1">{usernameError}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block mb-1.5">
                Weight (kg)
              </label>
              <input
                type="number"
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="e.g. 74.5"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm font-mono text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block mb-1.5">
                Height (cm)
              </label>
              <input
                type="number"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder="e.g. 176"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm font-mono text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block mb-1.5">
                Track / Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              >
                <option value="">Select</option>
                <option value="Male">Men</option>
                <option value="Female">Women</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block mb-1.5">
              Primary Training Focus
            </label>
            <input
              type="text"
              value={fitnessGoals}
              onChange={(e) => setFitnessGoals(e.target.value)}
              placeholder="e.g. Build lean muscle, trim waistline, improve 5KM endurance"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
            />
          </div>

          <button
            type="submit"
            disabled={savingStats}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider cursor-pointer transition"
          >
            {savingStats ? "Saving..." : "Save Profile Details"}
          </button>
        </form>

        {/* Assigned Coach & Membership Card */}
        <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Assigned Personal Coach
            </h2>
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#E10600]/10 border border-[#E10600]/30 text-[#E10600] flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#171717] dark:text-white truncate">
                  {assignedCoach || "AlexFitnessHub Coaching Desk"}
                </p>
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                  {typeof user.subscriptionPlan === "string" && user.subscriptionPlan && user.subscriptionPlan !== "none"
                    ? `${user.subscriptionPlan.toUpperCase()} Member`
                    : isPremium
                      ? "Active Premium Access"
                      : "Standard Athlete Account"}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setView("coach")}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
            <span>Open AI Coach Desk</span>
          </button>
        </div>
      </div>

      {/* Appearance Theme Selector */}
      <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-[#E10600]" />
            <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
              App Appearance
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setView("settings")}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Notification Settings</span>
          </button>
        </div>
        <ThemeModeSelector />
      </section>

      {/* Account Shortcuts */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Workout Notifications", desc: "Reminders, timing & chimes", view: "settings", icon: Bell },
          { label: "Community Arena", desc: "Connect with fellow athletes", view: "community", icon: Users },
          { label: "Transformation Stories", desc: "Athlete milestones & results", view: "success-stories", icon: Star },
          { label: "Saved Drills & PDFs", desc: "Bookmarked workouts & guides", view: "saved-exercises", icon: Bookmark },
          { label: "My Digital Journals", desc: "Purchased workbooks & downloads", view: "my-digital-products", icon: FileText },
          { label: "Body Stats Calculator", desc: "Macro & calorie targets", view: "bmiCalculator", icon: ShieldCheck }
        ].slice(0, 4).map((item) => {
          const IconComp = item.icon;
          return (
            <button
              key={item.view}
              type="button"
              onClick={() => setView(item.view)}
              className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 text-left flex items-center justify-between gap-3 transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="p-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#E10600] shrink-0">
                  <IconComp className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-black uppercase text-[#171717] dark:text-white truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate">
                    {item.desc}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#666666] dark:text-neutral-500 shrink-0" />
            </button>
          );
        })}
      </section>

      {/* Saved Plans & Purchases (Existing User History & Switcher) */}
      <section className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
              Saved Plans &amp; Purchases
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Choose one active challenge. All progress and purchases stay saved.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setView("my-digital-products")}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
            >
              Purchases &amp; PDFs
            </button>
            <button
              type="button"
              onClick={() => setShowPlanWizard(true)}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Change my plan
            </button>
          </div>
        </div>

        {(() => {
          const explicitGender = normalizeUserGender(user.gender || user.workoutTrack || "");
          const activeNorm = activeProgramId ? normalizeProgramCatalogKey(activeProgramId) : "";
          const savedEntries = Object.values(programProgress || {}).filter((p) =>
            Boolean(
              p &&
                (p.enrolled ||
                  p.hasJoined ||
                  p.enrolledByUser ||
                  (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
                  (p.progressPercent && p.progressPercent > 0))
            )
          );
          const visibleSaved = savedEntries.filter((item) => {
            if (isAdmin || !explicitGender) return true;
            const entry = getCoreProgramCatalogEntry(item.programId);
            return isAudienceVisibleToUser(resolveItemAudience(entry), explicitGender, false);
          });

          if (visibleSaved.length === 0) {
            const currentCatalog = CORE_PROGRAM_CATALOG_UI.find(
              (c) => normalizeProgramCatalogKey(c.id) === activeNorm
            );
            return (
              <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--fg)]">
                    {currentCatalog?.title || "Personalized Training Plan"}
                  </p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Tap &ldquo;Change my plan&rdquo; anytime to match a different goal or schedule.
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-2">
              {visibleSaved.map((item) => {
                const entry = getCoreProgramCatalogEntry(item.programId);
                const normId = normalizeProgramCatalogKey(item.programId);
                const isCurrent = Boolean(activeNorm && normId === activeNorm);
                const pct = Math.min(100, Math.max(0, Math.round(item.progressPercent || 0)));
                return (
                  <div
                    key={item.programId}
                    className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                      isCurrent
                        ? "bg-[var(--primary)]/5 border-[var(--primary)]"
                        : "bg-[var(--surface-2)] border-[var(--line)]"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProgramThumbnailImage
                        src={item.imageUrl || entry.thumbnailUrl}
                        fallbackSrc={getProgramFallbackArtwork(entry, "thumbnail")}
                        alt={item.programTitle || entry.title}
                        sizeClassName="w-12 h-12"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--fg)] truncate">
                          {item.programTitle || entry.title}
                        </p>
                        <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                          Day {Math.max(1, item.currentDay || 1)} · {pct}% done
                        </p>
                      </div>
                    </div>

                    {isCurrent ? (
                      <span className="px-3 py-1 rounded-full bg-[var(--primary)] text-white text-[11px] font-black uppercase shrink-0">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void setActiveTrainingProgram(item.programId, item)}
                        className="min-h-[36px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-xs font-bold text-[var(--fg)] shrink-0 cursor-pointer"
                      >
                        Set Active
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      {/* Coach Aura Injury Memory & Privacy Consent (relocated from full-screen Coach chat) */}
      <InjuryMemoryConsentCard uid={user.uid} onMemoryChange={() => {}} />

      {/* Account Controls: Reset Settings & Sign Out */}
      <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Account Actions
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
              Reset display preferences or sign out of your session.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowResetConfirm((v) => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#E10600]" />
              <span>Reset Settings</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {showResetConfirm && (
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E10600]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[#171717] dark:text-neutral-200">
              Reset local display and filter preferences? Your workouts, streak, and subscription stay saved.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                disabled={isResetting}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#666666] dark:text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={isResetting}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                {isResetting ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Strength Rankings & Badges Summary */}
      <StrengthProfileSection
        userId={user.uid}
        onOpenStrengthCenter={() => setView("strength")}
      />

      <CameraCaptureModal
        isOpen={showCameraModal}
        title="Update Athlete Profile Photo"
        defaultFacingMode="user"
        onClose={() => setShowCameraModal(false)}
        onCapture={async (captured) => {
          setShowCameraModal(false);
          setPhotoUploading(true);
          try {
            const { url } = await compressAndUploadAvatar(captured.file, user.uid);
            if (url) {
              await updateProfilePicture(url);
            }
          } catch (err: any) {
            setPhotoError(err?.message || "Failed to save profile photo.");
          } finally {
            setPhotoUploading(false);
          }
        }}
      />
      <ChallengePlanWizardModal
        open={showPlanWizard}
        mode="change"
        onClose={() => setShowPlanWizard(false)}
      />
    </div>
  );
}
