import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  AtSign,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  ExternalLink,
  Flame,
  Globe,
  Mail,
  MapPin,
  Navigation,
  Palette,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sliders,
  Upload,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { GymPageBackdrop } from "./GymBackgroundStage";
import ThemeModeSelector from "./ThemeModeSelector";
import WorkoutReminderCard from "./WorkoutReminderCard";
import PWAInstallButton from "./PWAInstallButton";
import NotificationSettingsPanel from "./settings/NotificationSettingsPanel";
import {
  getNotificationPermission,
  getSavedReminderSchedule,
  playWorkoutReminderChime,
  REMINDER_SCHEDULE_EVENT,
  saveReminderSchedule,
  WorkoutReminderSchedule
} from "../utils/pushNotificationService";
import {
  isUsernamePromptDismissed,
  markUsernamePromptDismissed,
  sanitizeUsernameInput,
  validateUsername
} from "../utils/username";
import { calculateNutritionTargets } from "../utils/nutritionTargets";
import { compressAndUploadAvatar } from "../utils/avatarUpload";
import {
  COMMON_TIMEZONES,
  formatTimeZoneClockPreview,
  getDeviceTimeZone,
  getMsUntilLocalMidnight,
  resolveUserTimeZone,
  setStoredTimeZone
} from "../utils/timezone";
import { formatRemainingTime } from "../utils/programWaitManager";
import {
  checkLocationPermissionStatus,
  isEmbeddedIframe,
  openNativeLocationSettings,
  subscribeLocationPermissionChange,
  type LocationPermissionState
} from "../platform/nativeLocation";
import { isCapacitorNative } from "../platform/apiClient";
import { Geolocation } from "@capacitor/geolocation";
import { setNewNavPreviewEnabled, useNavPreview } from "../utils/navPreview";
import { setWorkoutLoggerPreviewEnabled, useWorkoutLoggerPreview } from "../utils/workoutLoggerPreview";

interface SettingsViewProps {
  setView: (view: string) => void;
}

const LEAD_TIME_OPTIONS = [
  { value: 0, label: "At workout time" },
  { value: 15, label: "15 min before" },
  { value: 30, label: "30 min before" },
  { value: 60, label: "1 hour before" }
];

export default function SettingsView({ setView }: SettingsViewProps) {
  const { user, themeMode, resolvedTheme, resetAllSettings, updateProfileDetails, updateProfilePicture } = useApp();
  const newNavEnabled = useNavPreview();
  const workoutLoggerEnabled = useWorkoutLoggerPreview();
  const [schedule, setSchedule] = useState<WorkoutReminderSchedule>(() =>
    getSavedReminderSchedule()
  );
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [emailSavedNotice, setEmailSavedNotice] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetDoneNotice, setResetDoneNotice] = useState(false);

  // Athlete Username & Avatar editing
  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [usernameDraft, setUsernameDraft] = useState<string>(() => user?.username || "");
  const [usernameError, setUsernameError] = useState<string>("");
  const [savingUsername, setSavingUsername] = useState(false);
  const [usernameToast, setUsernameToast] = useState<string | null>(null);
  const [promptDismissed, setPromptDismissed] = useState<boolean>(() =>
    isUsernamePromptDismissed(user?.uid)
  );
  const [selectedTimeZone, setSelectedTimeZone] = useState<string>(
    () => user?.timeZone || "auto"
  );
  const [savingTimeZone, setSavingTimeZone] = useState(false);
  const [clockNow, setClockNow] = useState<number>(() => Date.now());

  // Location Check diagnostic state
  const [locPermState, setLocPermState] = useState<LocationPermissionState>("prompt");
  const [locIframeBlocked, setLocIframeBlocked] = useState<boolean>(false);
  const [locTesting, setLocTesting] = useState<boolean>(false);
  const [locTestResult, setLocTestResult] = useState<{
    status: "ok" | "denied" | "unavailable" | "timeout";
    message: string;
    accuracyM?: number;
    coordsLabel?: string;
    checkedAt?: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void checkLocationPermissionStatus().then((res) => {
      if (!active) return;
      setLocPermState(res.state);
      setLocIframeBlocked(Boolean(res.isIframeBlocked));
    });
    const unsub = subscribeLocationPermissionChange((next) => {
      if (!active) return;
      setLocPermState(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleTestGps = async () => {
    if (locTesting) return;
    setLocTesting(true);
    setLocTestResult(null);

    if (isCapacitorNative()) {
      try {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== "granted" && perm.coarseLocation !== "granted") {
          const req = await Geolocation.requestPermissions({
            permissions: ["location", "coarseLocation"]
          });
          if (req.location !== "granted" && req.coarseLocation !== "granted") {
            setLocPermState("denied");
            setLocTestResult({
              status: "denied",
              message: "Location permission denied. Open App Settings to allow Location."
            });
            setLocTesting(false);
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 15000
        });
        setLocPermState("granted");
        setLocTestResult({
          status: "ok",
          message: "GPS fix acquired.",
          accuracyM: Math.round(pos.coords.accuracy || 0),
          coordsLabel: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          checkedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        });
      } catch (err: any) {
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("denied") || msg.includes("permission")) {
          setLocPermState("denied");
          setLocTestResult({
            status: "denied",
            message: "Location permission denied on device."
          });
        } else if (msg.includes("timeout")) {
          setLocPermState("timeout");
          setLocTestResult({
            status: "timeout",
            message: "GPS fix timed out (15s). Move outdoors or near a window and try again."
          });
        } else {
          setLocPermState("unavailable");
          setLocTestResult({
            status: "unavailable",
            message: err?.message || "Device location (GPS) is turned off or unavailable."
          });
        }
      } finally {
        setLocTesting(false);
      }
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLocPermState("unavailable");
      setLocTestResult({
        status: "unavailable",
        message: "Geolocation is not supported in this browser."
      });
      setLocTesting(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocPermState("granted");
        setLocTestResult({
          status: "ok",
          message: "GPS fix acquired.",
          accuracyM: Math.round(pos.coords.accuracy || 0),
          coordsLabel: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          checkedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        });
        setLocTesting(false);
      },
      (err) => {
        if (err.code === 1) {
          setLocPermState("denied");
          setLocTestResult({
            status: "denied",
            message: isEmbeddedIframe()
              ? "Location permission blocked inside this embedded frame. Open in a new tab or allow Location for this site."
              : "Location permission blocked in browser settings."
          });
        } else if (err.code === 2) {
          setLocPermState("unavailable");
          setLocTestResult({
            status: "unavailable",
            message: "Device location (GPS) is turned off or unavailable."
          });
        } else {
          // Never mark timeout (code 3) as granted
          setLocPermState("timeout");
          setLocTestResult({
            status: "timeout",
            message: "GPS lock timed out (15s). Step toward clear sky and tap Test GPS again."
          });
        }
        setLocTesting(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  };

  useEffect(() => {
    setUsernameDraft(user?.username || "");
    setPromptDismissed(isUsernamePromptDismissed(user?.uid));
    setSelectedTimeZone(user?.timeZone || "auto");
  }, [user?.uid, user?.username, user?.timeZone]);

  const handleTimeZoneChange = async (nextTzValue: string) => {
    setSelectedTimeZone(nextTzValue);
    const resolved = nextTzValue === "auto" ? undefined : nextTzValue;
    setStoredTimeZone(resolved);
    if (!user) {
      setUsernameToast(`Time zone set to ${resolveUserTimeZone(resolved)}`);
      window.setTimeout(() => setUsernameToast(null), 3000);
      return;
    }
    setSavingTimeZone(true);
    try {
      await updateProfileDetails({ timeZone: resolved });
      setUsernameToast(`Time zone updated to ${resolveUserTimeZone(resolved)}`);
      window.setTimeout(() => setUsernameToast(null), 3000);
    } catch {
      setUsernameToast("Saved locally; cloud sync will retry.");
      window.setTimeout(() => setUsernameToast(null), 3000);
    } finally {
      setSavingTimeZone(false);
    }
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const clean = sanitizeUsernameInput(usernameDraft).trim();
    const err = validateUsername(clean);
    if (err) {
      setUsernameError(err);
      return;
    }
    setUsernameError("");
    setSavingUsername(true);
    try {
      await updateProfileDetails({
        username: clean,
        usernameLower: clean.toLowerCase()
      });
      markUsernamePromptDismissed(user.uid);
      setPromptDismissed(true);
      setUsernameToast(`Username updated to @${clean}`);
      window.setTimeout(() => setUsernameToast(null), 3000);
    } catch {
      setUsernameError("Could not save username right now. Please try again.");
    } finally {
      setSavingUsername(false);
    }
  };

  const handleDismissUsernamePrompt = () => {
    markUsernamePromptDismissed(user?.uid);
    setPromptDismissed(true);
  };

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    setAvatarError(null);
    setAvatarUploading(true);
    try {
      const { url } = await compressAndUploadAvatar(file, user.uid);
      await updateProfilePicture(url);
      setUsernameToast("Profile photo updated");
      window.setTimeout(() => setUsernameToast(null), 3000);
    } catch (err: unknown) {
      setAvatarError(err instanceof Error ? err.message : "Could not update photo.");
    } finally {
      setAvatarUploading(false);
    }
  };

  useEffect(() => {
    const syncSchedule = () => {
      setSchedule(getSavedReminderSchedule());
      setPermission(getNotificationPermission());
    };
    window.addEventListener(REMINDER_SCHEDULE_EVENT, syncSchedule);
    window.addEventListener("focus", syncSchedule);
    return () => {
      window.removeEventListener(REMINDER_SCHEDULE_EVENT, syncSchedule);
      window.removeEventListener("focus", syncSchedule);
    };
  }, []);

  const handleToggleEmailDispatches = async () => {
    const currentlyEnabled = schedule.emailNotificationsEnabled !== false;
    const updated: WorkoutReminderSchedule = {
      ...schedule,
      emailNotificationsEnabled: !currentlyEnabled,
      notificationEmail: schedule.notificationEmail || user?.email || ""
    };
    setSchedule(updated);
    await saveReminderSchedule(updated, user?.uid);
  };

  const handleSaveNotificationEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = (schedule.notificationEmail ?? user?.email ?? "").trim();
    const updated: WorkoutReminderSchedule = {
      ...schedule,
      notificationEmail: trimmed
    };
    if (trimmed) {
      try {
        localStorage.setItem("alexfit_reminder_email", trimmed);
      } catch {
        // Ignore restricted storage mode
      }
    }
    setSchedule(updated);
    await saveReminderSchedule(updated, user?.uid);
    setEmailSavedNotice(true);
    window.setTimeout(() => setEmailSavedNotice(false), 2500);
  };

  const handleLeadTimeChange = async (leadMinutes: number) => {
    const updated: WorkoutReminderSchedule = {
      ...schedule,
      leadTimeMinutes: leadMinutes
    };
    setSchedule(updated);
    await saveReminderSchedule(updated, user?.uid);
  };

  const handleToggleSound = async () => {
    const updated: WorkoutReminderSchedule = {
      ...schedule,
      soundEnabled: !schedule.soundEnabled
    };
    setSchedule(updated);
    await saveReminderSchedule(updated, user?.uid);
    if (updated.soundEnabled) {
      playWorkoutReminderChime();
    }
  };

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await resetAllSettings();
      setShowResetConfirm(false);
      setResetDoneNotice(true);
      window.setTimeout(() => setResetDoneNotice(false), 3000);
    } finally {
      setIsResetting(false);
    }
  };

  const activeThemeLabel =
    themeMode === "system"
      ? `System (${resolvedTheme === "dark" ? "Dark" : "Light"})`
      : themeMode === "dark"
        ? "Dark Mode"
        : "Light Mode";

  return (
    <div className="min-h-screen w-full max-w-5xl mx-auto px-4 py-4 space-y-3 text-[var(--text)] dark:text-white bg-[var(--background)] dark:bg-[#050505] transition-colors">
      <GymPageBackdrop tone="obsidian" />

      {/* Toast Notification for Username Save */}
      {usernameToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--surface)] dark:bg-[#111116] text-[var(--text)] dark:text-white border border-[#E10600]/50 shadow-2xl flex items-center gap-2 text-xs font-black uppercase tracking-wider"
        >
          <Check className="w-4 h-4 text-[#22C55E] shrink-0" />
          <span>{usernameToast}</span>
        </div>
      )}

      {/* Compact Dark App Header */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white flex items-center gap-2 truncate">
            <Sliders className="w-5 h-5 text-[#E10600] shrink-0" />
            <span className="truncate">Settings</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
            {activeThemeLabel} · Reminders {schedule.enabled ? "On" : "Paused"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setView(user ? "dashboard" : "home")}
          className="min-h-[40px] px-3 py-2 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/12 text-xs font-bold text-[var(--text)] dark:text-white flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-[#E10600]" />
          <span>Back</span>
        </button>
      </div>

      {/* One-time Prompt Banner for Existing Users Missing a Username */}
      {user && !user.username && !promptDismissed && (
        <div className="bg-gradient-to-r from-[#E10600]/12 via-white to-white dark:from-[#E10600]/18 dark:via-[#1C1C1C] dark:to-[#1C1C1C] border border-[#E10600]/40 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600] text-white flex items-center justify-center shrink-0">
              <AtSign className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
                Choose your username
              </h2>
              <p className="text-xs text-[#555555] dark:text-[#BDBDBD] mt-0.5">
                Pick a public @username (3–20 characters) for your greeting, athlete profile, and shareable cardio cards.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                usernameInputRef.current?.focus();
                usernameInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Set Username
            </button>
            <button
              type="button"
              onClick={handleDismissUsernamePrompt}
              aria-label="Dismiss username prompt"
              className="w-10 h-10 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Athlete Handle / Editable Username */}
      {user && (
        <section
          aria-labelledby="settings-username-heading"
          className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "Athlete"}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border-2 border-[#E10600]"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] flex items-center justify-center font-black text-base uppercase">
                    {(user.username || user.displayName || user.email || "A").charAt(0)}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <h2
                  id="settings-username-heading"
                  className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-1.5"
                >
                  <AtSign className="w-4 h-4 text-[#E10600] shrink-0" />
                  <span className="truncate">Athlete Identity</span>
                </h2>
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5 truncate">
                  {user.username
                    ? `Active handle: @${user.username}`
                    : "Set your athlete @username (3–20 letters, numbers, _ or .)."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={avatarUploading}
                onClick={() => avatarInputRef.current?.click()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:border-[#E10600]/60 border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {avatarUploading ? (
                  <span>Uploading...</span>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5 text-[#E10600]" />
                    <span>{user.photoURL ? "Change Photo" : "Upload Photo"}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {avatarError && (
            <p className="text-xs font-bold text-[#E10600]">{avatarError}</p>
          )}

          <form onSubmit={handleSaveUsername} className="space-y-2">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-sm font-mono font-black text-[#E10600]">
                  @
                </span>
                <input
                  ref={usernameInputRef}
                  type="text"
                  aria-label="Athlete username"
                  minLength={3}
                  maxLength={20}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="alex.athlete"
                  value={usernameDraft}
                  onChange={(e) => {
                    const clean = sanitizeUsernameInput(e.target.value);
                    setUsernameDraft(clean);
                    if (usernameError) {
                      setUsernameError(validateUsername(clean));
                    }
                  }}
                  className="w-full min-h-[44px] pl-9 pr-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm font-semibold text-[#171717] dark:text-white placeholder-[#888888] focus:outline-none focus:ring-2 focus:ring-[#E10600]"
                />
              </div>
              <button
                type="submit"
                disabled={savingUsername}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{savingUsername ? "Saving..." : "Save Username"}</span>
              </button>
            </div>
            {usernameError ? (
              <p className="text-xs font-bold text-[#E10600]">{usernameError}</p>
            ) : (
              <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD]">
                3–20 characters. Letters, numbers, underscores (_), and dots (.) only.
              </p>
            )}
          </form>
        </section>
      )}

      {/* Body Profile & Calorie Calibration */}
      {user && (() => {
        const computedTargets = calculateNutritionTargets(user);
        const displayCalories =
          user.nutritionProfile?.calorieTarget || computedTargets?.calorieTarget;
        return (
          <section
            aria-labelledby="settings-biometrics-heading"
            className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="settings-biometrics-heading"
                    className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
                  >
                    Body Profile &amp; Calorie Calibration
                  </h2>
                  {computedTargets ? (
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5 flex flex-wrap items-center gap-2">
                      <span>
                        {user.weight} kg · {user.height} cm · {user.age} yrs
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#E10600]">
                        <Flame className="w-3.5 h-3.5" />
                        {displayCalories?.toLocaleString()} kcal/day
                      </span>
                    </p>
                  ) : (
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                      Complete your body profile so daily calorie and macro targets match your body.
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setView(computedTargets ? "calculator" : "onboarding")}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-bold uppercase tracking-wider transition cursor-pointer whitespace-nowrap shrink-0"
              >
                {computedTargets ? "Recalculate Targets" : "Complete your profile"}
              </button>
            </div>
          </section>
        );
      })()}

      {/* Section 1: App Appearance */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-appearance-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                App Appearance
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Choose Dark Obsidian, Crisp Light, or follow your device System appearance automatically.
              </p>
            </div>
          </div>
        </div>

        <ThemeModeSelector />
      </section>

      {/* Section 1B: New Navigation (Preview) — OFF by default */}
      <section
        aria-labelledby="settings-nav-preview-heading"
        className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 text-[var(--primary)] flex items-center justify-center shrink-0">
              <Navigation className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-nav-preview-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)]"
              >
                New navigation (preview)
              </h2>
              <p className="text-xs text-[var(--fg-muted)] mt-0.5 max-w-xl">
                Try the rounded bottom bar with a raised center <strong>+</strong> quick-action button and swipe switching between all 6 tabs. Turn off anytime to return to the classic bar. You can also preview with <code className="font-mono text-[11px]">?nav=new</code>.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={newNavEnabled}
            aria-label="New navigation (preview)"
            onClick={() => setNewNavPreviewEnabled(!newNavEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
              newNavEnabled
                ? "bg-[var(--primary)] border-[var(--primary)]"
                : "bg-[var(--surface-2)] border-[var(--line)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                newNavEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      {/* Section 1C: Workout Logger & Feedback (Preview) — OFF by default */}
      <section
        aria-labelledby="settings-logger-preview-heading"
        className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 text-[var(--primary)] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="settings-logger-preview-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)]"
              >
                Workout logger &amp; feedback (preview)
              </h2>
              <p className="text-xs text-[var(--fg-muted)] mt-0.5 max-w-xl">
                Track per-set weight, reps or duration with checkboxes, automatic rest timer, personal record alerts, and post-workout feedback with a shareable summary card. You can also preview with <code className="font-mono text-[11px]">?logger=new</code>.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={workoutLoggerEnabled}
            aria-label="Workout logger & feedback (preview)"
            onClick={() => setWorkoutLoggerPreviewEnabled(!workoutLoggerEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
              workoutLoggerEnabled
                ? "bg-[var(--primary)] border-[var(--primary)]"
                : "bg-[var(--surface-2)] border-[var(--line)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                workoutLoggerEnabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      {/* Section 2: Workout Push Notifications */}
      <section
        aria-labelledby="settings-notifications-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#B38B1E] dark:text-[#D4AF37] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-notifications-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                Workout Notifications &amp; Timing
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Browser push permission: {permission === "granted" ? "Granted" : permission === "denied" ? "Blocked in browser" : permission === "unsupported" ? "Email fallback active" : "Not yet requested"}
              </p>
            </div>
          </div>
        </div>

        <WorkoutReminderCard />

        {/* Inline Lead Time & Chime Preferences */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                Reminder Lead Time
              </h3>
              <span className="text-[11px] font-mono text-[#666666] dark:text-[#BDBDBD] tabular-nums">
                {schedule.leadTimeMinutes === 0
                  ? "Exact start"
                  : `${schedule.leadTimeMinutes}m prior`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {LEAD_TIME_OPTIONS.map((opt) => {
                const active = schedule.leadTimeMinutes === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleLeadTimeChange(opt.value)}
                    aria-pressed={active}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-[#E10600] text-white border-[#E10600] shadow-xs"
                        : "bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                  Athletic Audio Chime
                </h3>
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                  Play a crisp two-tone chime alongside scheduled workout alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleSound}
                aria-pressed={schedule.soundEnabled}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  schedule.soundEnabled
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-white dark:bg-[#1C1C1C] text-[#666666] dark:text-neutral-300 border-[#E5E5E5] dark:border-[#303030]"
                }`}
              >
                {schedule.soundEnabled ? (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>Sound On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4" />
                    <span>Muted</span>
                  </>
                )}
              </button>
            </div>
            <button
              type="button"
              onClick={playWorkoutReminderChime}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#171717] dark:text-white transition cursor-pointer self-start whitespace-nowrap"
            >
              Preview Alert Chime
            </button>
          </div>
        </div>
      </section>

      {/* Section 2B: Time Zone & Midnight Unlock */}
      <section
        aria-labelledby="settings-timezone-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-timezone-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                Time Zone &amp; Midnight Unlock
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Next workout day unlocks automatically at 12:00 AM midnight in this time zone.
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <div className="text-[11px] font-mono font-bold text-[#E10600]">
              Local time: {formatTimeZoneClockPreview(selectedTimeZone === "auto" ? undefined : selectedTimeZone, clockNow)}
            </div>
            <div className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
              Unlocks in {formatRemainingTime(getMsUntilLocalMidnight(clockNow, selectedTimeZone === "auto" ? undefined : selectedTimeZone))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="timezone-select" className="text-[11px] font-mono uppercase text-[#666666] dark:text-neutral-400 block mb-1.5">
              Active Training Time Zone
            </label>
            <select
              id="timezone-select"
              value={selectedTimeZone}
              disabled={savingTimeZone}
              onChange={(e) => void handleTimeZoneChange(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm font-semibold text-[#171717] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E10600]"
            >
              <option value="auto">
                Auto-Detect Device Time Zone ({getDeviceTimeZone()})
              </option>
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label} — {tz.id}
                </option>
              ))}
              {selectedTimeZone !== "auto" &&
                !COMMON_TIMEZONES.some((t) => t.id === selectedTimeZone) && (
                  <option value={selectedTimeZone}>{selectedTimeZone}</option>
                )}
            </select>
          </div>
        </div>
      </section>

      {/* Section 2C: Location Check & GPS Diagnostics */}
      <section
        aria-labelledby="settings-location-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-location-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                Location Check (Cardio GPS)
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Verify browser, HTTPS, and device GPS readiness before starting outdoor routes.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={locTesting}
            onClick={() => void handleTestGps()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            {locTesting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Testing GPS...</span>
              </>
            ) : (
              <>
                <Navigation className="w-3.5 h-3.5" />
                <span>Test GPS</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
              Permission State
            </div>
            <div
              className={`text-xs font-black uppercase mt-1 ${
                locPermState === "granted"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : locPermState === "denied" || locPermState === "unavailable"
                    ? "text-[#E10600]"
                    : "text-amber-600 dark:text-[#D4AF37]"
              }`}
            >
              {locPermState === "granted"
                ? "Granted"
                : locPermState === "denied"
                  ? "Blocked / Denied"
                  : locPermState === "unavailable"
                    ? "GPS Unavailable / Off"
                    : locPermState === "timeout"
                      ? "Timed Out (Retry)"
                      : "Prompt Required"}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
              Secure Context
            </div>
            <div
              className={`text-xs font-black uppercase mt-1 ${
                typeof window !== "undefined" && window.isSecureContext
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-[#E10600]"
              }`}
            >
              {typeof window !== "undefined" && window.isSecureContext
                ? "HTTPS / Secure"
                : "Insecure (HTTPS needed)"}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
              Frame Context
            </div>
            <div className="text-xs font-black uppercase mt-1 text-[#171717] dark:text-white">
              {isEmbeddedIframe() ? "Embedded Preview" : "Standalone Tab"}
            </div>
          </div>
        </div>

        {(isEmbeddedIframe() || locIframeBlocked) && typeof window !== "undefined" && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-[#171717] dark:text-amber-100">
              Embedded previews often block browser GPS prompts. Open in a full browser tab for reliable GPS testing.
            </div>
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white text-black border border-black/15 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>Open in a new tab</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {isCapacitorNative() && locPermState === "denied" && (
          <button
            type="button"
            onClick={() => void openNativeLocationSettings()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-black text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            Open App Settings
          </button>
        )}

        {locTestResult && (
          <div
            className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
              locTestResult.status === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : locTestResult.status === "timeout"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-200"
                  : "bg-red-500/10 border-red-500/30 text-[#E10600] dark:text-red-300"
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              {locTestResult.status === "ok" ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{locTestResult.message}</span>
            </div>
            {locTestResult.status === "ok" && (
              <div className="font-mono text-[11px] opacity-90">
                Accuracy: ±{locTestResult.accuracyM}m · Coords: {locTestResult.coordsLabel} · Checked {locTestResult.checkedAt}
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] p-3.5 space-y-1.5 text-[11px] text-[#555555] dark:text-neutral-300">
          <div>
            <strong className="text-[#171717] dark:text-white">Android Chrome:</strong> Tap the tune/lock icon in the address bar → Permissions → Location → Allow.
          </div>
          <div>
            <strong className="text-[#171717] dark:text-white">iPhone Safari:</strong> Settings → Privacy &amp; Security → Location Services → Safari Websites → While Using the App.
          </div>
          <div>
            <strong className="text-[#171717] dark:text-white">Installed App (APK / IPA):</strong> Phone Settings → Apps → ALEXFITNESSHUB → Permissions → Location → Allow all the time / While using.
          </div>
        </div>
      </section>

      {/* Section 3: Direct Email Workout Dispatches */}
      <section
        aria-labelledby="settings-email-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-email-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                Direct Email Dispatches
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Receive morning training dispatches and 7-day accountability summaries in your inbox.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleEmailDispatches}
            aria-pressed={schedule.emailNotificationsEnabled !== false}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition cursor-pointer whitespace-nowrap shrink-0 ${
              schedule.emailNotificationsEnabled !== false
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-neutral-300 border-[#E5E5E5] dark:border-[#303030]"
            }`}
          >
            {schedule.emailNotificationsEnabled !== false ? "Email Active" : "Email Paused"}
          </button>
        </div>

        <form onSubmit={handleSaveNotificationEmail} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="email"
            aria-label="Notification email address"
            placeholder={user?.email || "athlete@example.com"}
            value={schedule.notificationEmail ?? (user?.email || "")}
            onChange={(e) =>
              setSchedule((prev) => ({ ...prev, notificationEmail: e.target.value }))
            }
            disabled={schedule.emailNotificationsEnabled === false}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white placeholder-[#888888] focus:outline-none focus:ring-2 focus:ring-[#E10600] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={schedule.emailNotificationsEnabled === false}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            {emailSavedNotice ? (
              <>
                <Check className="w-4 h-4" />
                <span>Saved</span>
              </>
            ) : (
              <span>Save Email</span>
            )}
          </button>
        </form>
      </section>

      {/* Push Notifications & Daily Reminders (FCM) */}
      <NotificationSettingsPanel />

      {/* Install App (PWA) */}
      <PWAInstallButton variant="banner" />
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#171717] dark:text-white">Install Guide</p>
          <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
            Steps for Android Chrome and iPhone Safari
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("afh:open-install-sheet"))}
          className="shrink-0 min-h-[38px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#171717] dark:text-white cursor-pointer"
        >
          Install app
        </button>
      </div>

      {/* Section 4: Preferences & Data Safety */}
      <section
        aria-labelledby="settings-reset-heading"
        className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#D4AF37] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="settings-reset-heading"
                className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white"
              >
                Reset App Preferences
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5 max-w-xl">
                Restore local theme, filters, and calibration preferences without deleting your account, workout history, or Cloud Firestore progress.
              </p>
            </div>
          </div>

          {!showResetConfirm && (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#E10600]/10 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4 text-[#E10600]" />
              <span>Reset Preferences</span>
            </button>
          )}
        </div>

        {showResetConfirm && (
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E10600]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs font-semibold text-[#171717] dark:text-neutral-200">
              Reset local display and filter preferences? Your workouts, streak, and subscription remain untouched.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                disabled={isResetting}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#666666] dark:text-neutral-300 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={isResetting}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap"
              >
                {isResetting ? "Resetting..." : "Confirm Reset"}
              </button>
            </div>
          </div>
        )}

        {resetDoneNotice && (
          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
            Local preferences have been reset cleanly.
          </p>
        )}
      </section>
    </div>
  );
}
