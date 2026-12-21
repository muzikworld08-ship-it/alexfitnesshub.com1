import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bike,
  CheckCircle2,
  ChevronRight,
  CloudOff,
  Compass,
  Flame,
  Footprints,
  Gauge,
  History,
  Loader2,
  Mountain,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Share2,
  Target,
  Timer,
  Trash2,
  Trees,
  Trophy,
  Users,
  X,
  Zap
} from "lucide-react";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useApp } from "../context/AppContext";
import AppPageHeader from "./AppPageHeader";
import { setCardioLiveActive } from "../utils/workoutFocusSignal";
import { registerOverlayBackHandler } from "../utils/backNavigation";
import { formatAthleteHandle } from "../utils/username";
import { isCapacitorNative } from "../platform/apiClient";
import {
  CardioActivityDraft,
  CardioActivityRecord,
  CardioActivityType,
  CardioCompletionDraft,
  CardioGoal,
  CardioPaceProfile,
  CardioProgramme,
  GpsRoutePoint
} from "../types/cardio";
import {
  buildDefaultPaceProfile,
  CARDIO_ACTIVITY_LIST,
  computePersonalRecords,
  formatDurationClock,
  formatPace,
  getActivityConfig,
  summarizeCardioPeriod
} from "../utils/cardioAnalytics";
import {
  checkLocationPermissionStatus,
  isEmbeddedIframe,
  loadActiveCardioDraft,
  loadCompletionCardioDraft,
  openNativeLocationSettings,
  requestLocationPermission,
  saveActiveCardioDraft,
  saveCompletionCardioDraft,
  subscribeLocationPermissionChange
} from "../platform/nativeLocation";
import {
  deleteCardioActivityById,
  deleteCardioGoal,
  flushPendingCardioSyncQueue,
  getCachedCardioActivities,
  getPendingSyncQueue,
  loadActivityRoutePoints,
  loadCardioGoals,
  loadCardioPaceProfile,
  loadUserCardioActivitiesPage,
  saveCardioActivityIdempotent,
  saveCardioGoal,
  saveCardioPaceProfile,
  subscribePublishedCardioProgrammes,
  updateCardioActivityMetadata
} from "../services/cardioService";
import LiveCardioTrackerModal from "./cardio/LiveCardioTrackerModal";
import ActivityCompletionSheet from "./cardio/ActivityCompletionSheet";
import CardioShareModal from "./cardio/CardioShareModal";
import CardioDashboardCharts from "./cardio/CardioDashboardCharts";
import CardioActivityDetailModal from "./cardio/CardioActivityDetailModal";
import CardioCommunityFeed from "./cardio/CardioCommunityFeed";

export interface CardioSessionEntry {
  id: string;
  type: string;
  durationMinutes: number;
  distanceKm?: number;
  caloriesBurned: number;
  date: string;
  notes?: string;
}

interface CardioViewProps {
  setView?: (view: string) => void;
}

type CardioSectionId =
  | "main"
  | "intervals"
  | "programmes"
  | "history"
  | "analytics"
  | "goals"
  | "community";

type PermissionGateModalState =
  | { type: "prompt"; sport: CardioActivityType }
  | { type: "denied"; sport: CardioActivityType; message: string }
  | { type: "gps_off"; sport: CardioActivityType; message: string }
  | { type: "timeout"; sport: CardioActivityType; message: string }
  | null;

const PRIMARY_SPORT_CARDS: Array<{
  id: CardioActivityType;
  title: string;
  subtitle: string;
}> = [
  { id: "running", title: "Run", subtitle: "Outdoor GPS road & track pacing" },
  { id: "walking", title: "Walk", subtitle: "Steady aerobic recovery & steps" },
  { id: "cycling", title: "Ride", subtitle: "Route speed & climb elevation" }
];

const MORE_SPORTS_LIST: Array<{
  id: CardioActivityType;
  title: string;
  tag: string;
}> = [
  { id: "hiking", title: "Hiking", tag: "Outdoor GPS" },
  { id: "trail_running", title: "Trail Run", tag: "Outdoor GPS" },
  { id: "indoor_running", title: "Indoor Run", tag: "No GPS needed" },
  { id: "indoor_cycling", title: "Indoor Cycling", tag: "No GPS needed" },
  { id: "jump_rope", title: "Jump Rope", tag: "No GPS needed" },
  { id: "cardio_intervals", title: "Cardio Intervals", tag: "No GPS needed" },
  { id: "other_cardio", title: "Other", tag: "No GPS needed" }
];

function getActivityIcon(type: CardioActivityType): React.ComponentType<{ className?: string }> {
  switch (type) {
    case "running":
      return Footprints;
    case "walking":
      return Compass;
    case "cycling":
    case "indoor_cycling":
      return Bike;
    case "hiking":
      return Mountain;
    case "trail_running":
      return Trees;
    case "indoor_running":
      return Gauge;
    case "jump_rope":
      return Repeat;
    case "cardio_intervals":
      return Timer;
    default:
      return Flame;
  }
}

export default function CardioView({ setView: _setView }: CardioViewProps) {
  const { user } = useApp();
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const uid = user?.uid || "guest";
  const displayName = formatAthleteHandle(user, "ALEXFITNESSHUB Athlete");

  const [activeSection, setActiveSection] = useState<CardioSectionId>("main");
  const [selectedActivityType, setSelectedActivityType] = useState<CardioActivityType>("running");
  const [moreSportsOpen, setMoreSportsOpen] = useState<boolean>(false);
  const [permModal, setPermModal] = useState<PermissionGateModalState>(null);

  const [programmes, setProgrammes] = useState<CardioProgramme[]>([]);
  const [programmesLoading, setProgrammesLoading] = useState<boolean>(true);

  // Guided Intervals Builder state
  const [intervalName, setIntervalName] = useState<string>("Jump Rope / Conditioning Intervals");
  const [intervalModality, setIntervalModality] = useState<CardioActivityType>("jump_rope");
  const [intervalRounds, setIntervalRounds] = useState<number>(6);
  const [intervalWorkSec, setIntervalWorkSec] = useState<number>(40);
  const [intervalRestSec, setIntervalRestSec] = useState<number>(
    () => globalTimerSettings.categoryRestSeconds.cardio_intervals || 30
  );

  // Data state
  const [activities, setActivities] = useState<CardioActivityRecord[]>(() =>
    getCachedCardioActivities(uid)
  );
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(false);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const [goals, setGoals] = useState<CardioGoal[]>([]);
  const [paceProfile, setPaceProfile] = useState<CardioPaceProfile>(() =>
    buildDefaultPaceProfile(uid)
  );

  // Sync & Notification State
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => getPendingSyncQueue(uid).length
  );
  const [syncingNow, setSyncingNow] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Recovery & Modals State
  const [resumableActiveDraft, setResumableActiveDraft] = useState<CardioActivityDraft | null>(
    () => loadActiveCardioDraft(uid)
  );
  const [completionDraft, setCompletionDraft] = useState<CardioCompletionDraft | null>(() =>
    loadCompletionCardioDraft(uid)
  );
  const [liveTrackerOpen, setLiveTrackerOpen] = useState<boolean>(false);
  const [liveInitialDraft, setLiveInitialDraft] = useState<CardioActivityDraft | null>(null);

  const [detailActivity, setDetailActivity] = useState<CardioActivityRecord | null>(null);
  const [sharePayload, setSharePayload] = useState<{
    activity: CardioActivityRecord;
    routePoints?: GpsRoutePoint[];
  } | null>(null);

  // History Filters
  const [historyFilter, setHistoryFilter] = useState<CardioActivityType | "all">("all");
  const [historySearch, setHistorySearch] = useState<string>("");

  // Goal Creator Form
  const [goalTitle, setGoalTitle] = useState<string>("");
  const [goalMetric, setGoalMetric] = useState<CardioGoal["metric"]>("distance_km");
  const [goalPeriod, setGoalPeriod] = useState<CardioGoal["period"]>("weekly");
  const [goalType, setGoalType] = useState<CardioActivityType | "all">("running");
  const [goalTarget, setGoalTarget] = useState<string>("25");
  const [savingGoal, setSavingGoal] = useState<boolean>(false);

  const flashNotice = (msg: string) => {
    setBannerNotice(msg);
    window.setTimeout(() => setBannerNotice(null), 4500);
  };

  const refreshAllCardioData = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const flushRes = await flushPendingCardioSyncQueue(user?.uid);
      if (flushRes.lastError && flushRes.remainingCount > 0) {
        setSyncError(`Sync failed: ${flushRes.lastError}`);
      } else {
        setSyncError(null);
      }
      const [pageRes, loadedGoals, loadedPace] = await Promise.all([
        loadUserCardioActivitiesPage(uid, 25),
        loadCardioGoals(uid),
        loadCardioPaceProfile(uid)
      ]);
      setActivities(pageRes.items);
      setLastDoc(pageRes.lastDoc);
      setHasMoreHistory(pageRes.hasMore);
      setGoals(loadedGoals);
      setPaceProfile(loadedPace);
      setPendingSyncCount(getPendingSyncQueue(uid).length);
    } finally {
      setLoadingInitial(false);
    }
  }, [uid, user?.uid]);

  useEffect(() => {
    setResumableActiveDraft(loadActiveCardioDraft(uid));
    setCompletionDraft(loadCompletionCardioDraft(uid));
    void refreshAllCardioData();
  }, [uid, refreshAllCardioData]);

  // Signal live GPS state so mobile edge tab hides during active cardio tracking
  useEffect(() => {
    setCardioLiveActive(liveTrackerOpen);
    return () => setCardioLiveActive(false);
  }, [liveTrackerOpen]);

  useEffect(() => {
    if (!moreSportsOpen) return;
    return registerOverlayBackHandler("cardio-more-sports", () => {
      setMoreSportsOpen(false);
      return true;
    });
  }, [moreSportsOpen]);

  useEffect(() => {
    if (!permModal) return;
    const unsubBack = registerOverlayBackHandler("cardio-perm-gate", () => {
      setPermModal(null);
      return true;
    });
    const unsubPerm = subscribeLocationPermissionChange((nextState) => {
      if (nextState === "granted" && permModal.type !== "prompt") {
        setSelectedActivityType(permModal.sport);
        setLiveInitialDraft(null);
        setPermModal(null);
        setMoreSportsOpen(false);
        setLiveTrackerOpen(true);
      } else if (nextState === "denied" && permModal.type === "prompt") {
        setPermModal({
          type: "denied",
          sport: permModal.sport,
          message:
            "Location permission is blocked in your browser. Enable Location for this site and tap Try again."
        });
      }
    });
    return () => {
      unsubBack();
      unsubPerm();
    };
  }, [permModal]);

  useEffect(() => {
    if (!detailActivity) return;
    return registerOverlayBackHandler("cardio-activity-detail", () => {
      setDetailActivity(null);
      return true;
    });
  }, [detailActivity]);

  useEffect(() => {
    if (!sharePayload) return;
    return registerOverlayBackHandler("cardio-share-modal", () => {
      setSharePayload(null);
      return true;
    });
  }, [sharePayload]);

  useEffect(() => {
    if (!completionDraft) return;
    return registerOverlayBackHandler("cardio-completion-sheet", () => {
      setCompletionDraft(null);
      return true;
    });
  }, [completionDraft]);

  useEffect(() => {
    if (activeSection === "main") return;
    return registerOverlayBackHandler("cardio-sub-section", () => {
      setActiveSection("main");
      return true;
    });
  }, [activeSection]);

  useEffect(() => {
    setProgrammesLoading(true);
    const unsub = subscribePublishedCardioProgrammes(
      (list) => {
        setProgrammes(list);
        setProgrammesLoading(false);
      },
      () => setProgrammesLoading(false)
    );
    return () => unsub();
  }, []);

  const handleLaunchGuidedIntervals = () => {
    const safeRounds = Math.max(1, Math.min(30, Number(intervalRounds) || 6));
    const safeWork = Math.max(10, Math.min(300, Number(intervalWorkSec) || 40));
    const safeRest = Math.max(5, Math.min(300, Number(intervalRestSec) || 30));
    const cfg = getActivityConfig(intervalModality);
    startGuidedWorkout({
      title: intervalName.trim() || `${cfg.label} Intervals`,
      category: "cardio_intervals",
      workMode: "countdown",
      exercises: [
        {
          id: `cardio_int_${Date.now()}`,
          name: `${cfg.label} Interval`,
          sets: safeRounds,
          reps: `${safeWork}s work`,
          workSeconds: safeWork,
          restSeconds: safeRest,
          category: "cardio_intervals"
        }
      ]
    });
  };

  // Automatic background queue flush when back online
  useEffect(() => {
    const handleOnline = async () => {
      if (!user?.uid) return;
      const res = await flushPendingCardioSyncQueue(user.uid);
      setPendingSyncCount(res.remainingCount);
      if (res.flushedCount > 0) {
        flashNotice(`Synced ${res.flushedCount} queued cardio session(s) to Cloud Firestore.`);
        void refreshAllCardioData();
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [user?.uid, refreshAllCardioData]);

  const handleManualFlushSync = async () => {
    setSyncingNow(true);
    setSyncError(null);
    try {
      const res = await flushPendingCardioSyncQueue(user?.uid);
      setPendingSyncCount(res.remainingCount);
      if (res.flushedCount > 0 && res.remainingCount === 0) {
        flashNotice(`Synced ${res.flushedCount} offline cardio session(s).`);
        await refreshAllCardioData();
      } else if (res.remainingCount === 0) {
        flashNotice("All cardio activities are synced with Cloud Firestore.");
      } else {
        const msg = res.lastError
          ? `Sync failed: ${res.lastError}`
          : "Still waiting for network or authentication to complete cloud sync.";
        setSyncError(msg);
        flashNotice(msg);
      }
    } finally {
      setSyncingNow(false);
    }
  };

  const handleLoadMoreHistory = async () => {
    if (!lastDoc || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await loadUserCardioActivitiesPage(uid, 25, lastDoc);
      setActivities((prev) => {
        const ids = new Set(prev.map((p) => p.id));
        return [...prev, ...next.items.filter((i) => !ids.has(i.id))];
      });
      setLastDoc(next.lastDoc);
      setHasMoreHistory(next.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const openTrackerDirectly = (type: CardioActivityType) => {
    setSelectedActivityType(type);
    setLiveInitialDraft(null);
    setPermModal(null);
    setMoreSportsOpen(false);
    setLiveTrackerOpen(true);
  };

  const handleStartNewSession = async (type: CardioActivityType) => {
    setMoreSportsOpen(false);
    const cfg = getActivityConfig(type);
    if (!cfg.usesGps) {
      openTrackerDirectly(type);
      return;
    }

    const permStatus = await checkLocationPermissionStatus();
    if (permStatus.state === "granted") {
      openTrackerDirectly(type);
      return;
    }
    if (permStatus.state === "denied") {
      setPermModal({
        type: "denied",
        sport: type,
        message:
          permStatus.message ||
          "Location access is blocked. Enable location in browser or phone settings to track routes."
      });
      return;
    }
    if (permStatus.state === "unavailable") {
      setPermModal({
        type: "gps_off",
        sport: type,
        message:
          permStatus.message ||
          "Turn on device location (GPS) to map your outdoor route."
      });
      return;
    }
    setPermModal({ type: "prompt", sport: type });
  };

  const handlePermissionModalAllow = async (sport: CardioActivityType) => {
    const res = await requestLocationPermission();
    if (res.granted) {
      openTrackerDirectly(sport);
      return;
    }
    if (res.timedOut) {
      setPermModal({
        type: "timeout",
        sport,
        message:
          res.message ||
          "GPS timed out after retrying (20s). Step near a window or outdoors and tap Try again."
      });
      return;
    }
    if (res.unavailable) {
      setPermModal({
        type: "gps_off",
        sport,
        message:
          res.message ||
          "Device location (GPS) is turned off or unavailable."
      });
      return;
    }
    setPermModal({
      type: "denied",
      sport,
      message:
        res.message ||
        "Location permission blocked. Follow the steps below and tap Try again."
    });
  };

  const handleSwitchModalToIndoor = (sport: CardioActivityType) => {
    const indoorSport: CardioActivityType =
      sport === "cycling" ? "indoor_cycling" : "indoor_running";
    openTrackerDirectly(indoorSport);
  };

  const handleResumeInterruptedSession = () => {
    if (!resumableActiveDraft) return;
    setSelectedActivityType(resumableActiveDraft.activityType);
    setLiveInitialDraft(resumableActiveDraft);
    setLiveTrackerOpen(true);
  };

  const handleFinishLiveSession = (draft: CardioCompletionDraft) => {
    setLiveTrackerOpen(false);
    setLiveInitialDraft(null);
    setResumableActiveDraft(null);
    setCompletionDraft(draft);
  };

  const handleSaveCompletedActivity = async (
    record: CardioActivityRecord,
    routePoints: GpsRoutePoint[]
  ) => {
    const saveRes = await saveCardioActivityIdempotent(record, routePoints);
    setCompletionDraft(null);
    setActivities((prev) => [
      saveRes.record,
      ...prev.filter((a) => a.id !== saveRes.record.id)
    ]);
    setPendingSyncCount(getPendingSyncQueue(uid).length);
    if (saveRes.synced) {
      setSyncError(null);
      flashNotice("Activity saved & synced to Cloud Firestore!");
    } else {
      const errLabel = saveRes.code
        ? `Sync failed: ${saveRes.code} on ${saveRes.docPath || "cardio_activities"} — ${saveRes.error || "Saved locally."}`
        : saveRes.error || "Saved locally! Will auto-sync when connected.";
      setSyncError(errLabel);
      flashNotice(errLabel);
    }
    setSharePayload({ activity: saveRes.record, routePoints });
  };

  const handleUpdateActivityMetadata = async (
    activityId: string,
    updates: Partial<Pick<CardioActivityRecord, "title" | "description" | "visibility">>
  ) => {
    await updateCardioActivityMetadata(uid, activityId, updates);
    setActivities((prev) =>
      prev.map((a) => (a.id === activityId ? { ...a, ...updates } : a))
    );
    if (detailActivity && detailActivity.id === activityId) {
      setDetailActivity((d) => (d ? { ...d, ...updates } : null));
    }
    flashNotice("Activity details updated.");
  };

  const handleDeleteActivity = async (activityId: string) => {
    await deleteCardioActivityById(user?.uid || uid, activityId);
    setActivities((prev) => prev.filter((a) => a.id !== activityId));
    setPendingSyncCount(getPendingSyncQueue(uid).length);
    flashNotice("Activity removed.");
  };

  const handleOpenShareForRecord = async (act: CardioActivityRecord) => {
    const pts = await loadActivityRoutePoints(act.id);
    setSharePayload({ activity: act, routePoints: pts });
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget = parseFloat(goalTarget);
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) return;

    setSavingGoal(true);
    try {
      const nowIso = new Date().toISOString();
      const newGoal: CardioGoal = {
        id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: uid,
        title:
          goalTitle.trim() ||
          `${goalPeriod === "weekly" ? "Weekly" : "Monthly"} ${
            goalType === "all" ? "Cardio" : getActivityConfig(goalType).label
          } Target`,
        activityType: goalType,
        metric: goalMetric,
        period: goalPeriod,
        targetValue: numericTarget,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await saveCardioGoal(newGoal);
      setGoals((prev) => [newGoal, ...prev]);
      setGoalTitle("");
      flashNotice("Cardio goal created!");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    await deleteCardioGoal(uid, goalId);
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
  };

  const weeklySummary = useMemo(
    () => summarizeCardioPeriod(activities, "week", "all"),
    [activities]
  );

  const personalRecords = useMemo(() => computePersonalRecords(activities), [activities]);

  const goalProgressList = useMemo(() => {
    return goals.map((g) => {
      const days = g.period === "weekly" ? 7 : 30;
      const cutoff = Date.now() - days * 86400000;
      const matching = activities.filter(
        (a) =>
          new Date(a.date).getTime() >= cutoff &&
          (g.activityType === "all" || a.activityType === g.activityType)
      );

      let current = 0;
      if (g.metric === "distance_km") {
        current = Number(matching.reduce((s, a) => s + a.distanceKm, 0).toFixed(2));
      } else if (g.metric === "sessions") {
        current = matching.length;
      } else {
        current = Math.round(matching.reduce((s, a) => s + a.movingTimeSec / 60, 0));
      }
      const pct = Math.min(100, Math.round((current / Math.max(0.01, g.targetValue)) * 100));
      return { goal: g, current, pct, achieved: current >= g.targetValue };
    });
  }, [goals, activities]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activities.filter((a) => {
      const matchType = historyFilter === "all" || a.activityType === historyFilter;
      const matchQuery =
        !q ||
        a.title.toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [activities, historyFilter, historySearch]);

  const sectionTitle = useMemo(() => {
    switch (activeSection) {
      case "history":
        return historyFilter === "all"
          ? "Cardio History"
          : `${getActivityConfig(historyFilter).label} History`;
      case "analytics":
        return "Performance Analytics";
      case "goals":
        return "Goals & PRs";
      case "intervals":
        return "Guided Intervals";
      case "programmes":
        return "Cardio Programmes";
      case "community":
        return "Cardio Community";
      default:
        return "Cardio";
    }
  }, [activeSection, historyFilter]);

  return (
    <div className="min-h-screen w-full bg-[var(--background)] dark:bg-[#050505] text-[var(--text)] dark:text-white">
      <div className="max-w-3xl mx-auto px-4 py-4 space-y-4 pb-28">
        <AppPageHeader
          title={sectionTitle}
          onBack={
            activeSection !== "main"
              ? () => setActiveSection("main")
              : undefined
          }
          rightSlot={
            activeSection === "main" ? (
              <button
                type="button"
                onClick={() => {
                  setHistoryFilter("all");
                  setActiveSection("history");
                }}
                aria-label="Open activity history"
                className="w-10 h-10 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/10 flex items-center justify-center text-[var(--text)] dark:text-white cursor-pointer"
              >
                <History className="w-4 h-4 text-[#E10600]" />
              </button>
            ) : undefined
          }
        />

        {/* Interrupted Session Recovery Banner */}
        {resumableActiveDraft && !liveTrackerOpen && (
          <div className="p-3.5 rounded-2xl bg-amber-950/50 border border-amber-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black uppercase text-amber-200">
                Unfinished Live Cardio Recording Found
              </div>
              <p className="text-xs text-amber-300">
                {getActivityConfig(resumableActiveDraft.activityType).label} ·{" "}
                {resumableActiveDraft.distanceKm.toFixed(2)} km logged.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  saveActiveCardioDraft(uid, null);
                  setResumableActiveDraft(null);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 border border-amber-400/40 text-xs font-bold cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleResumeInterruptedSession}
                className="min-h-[40px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase cursor-pointer"
              >
                Resume Session
              </button>
            </div>
          </div>
        )}

        {/* Slim 1-Line Offline Queue / Sync Error Banner */}
        {(pendingSyncCount > 0 || syncError) && (
          <div
            className={`px-4 py-2.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border flex items-center justify-between gap-3 ${
              syncError ? "border-[#E10600]/50" : "border-sky-500/35"
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-white min-w-0">
              <CloudOff
                className={`w-4 h-4 shrink-0 ${syncError ? "text-[#E10600]" : "text-sky-400"}`}
              />
              <span className="line-clamp-2">
                {syncError || `${pendingSyncCount} activity record(s) queued offline for Cloud sync.`}
              </span>
            </div>
            <button
              type="button"
              disabled={syncingNow}
              onClick={() => void handleManualFlushSync()}
              className="min-h-[34px] px-3 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? "animate-spin" : ""}`} />
              <span>{syncingNow ? "Syncing..." : "Sync Now"}</span>
            </button>
          </div>
        )}

        {bannerNotice && (
          <div className="p-3.5 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerNotice}</span>
          </div>
        )}

        {/* =================================================================
            MAIN CARDIO HOME — 3 ICON TILES (RUN/WALK/RIDE) + SINGLE START
           ================================================================= */}
        {activeSection === "main" && (
          <div className="space-y-4">
            {/* Compact Sport Selector Card */}
            <section className="rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-4 space-y-3.5">
              <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Choose cardio activity">
                {PRIMARY_SPORT_CARDS.map((card) => {
                  const Icon = getActivityIcon(card.id);
                  const sportWeekStats = weeklySummary.byCategory[card.id];
                  const isSelected = selectedActivityType === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedActivityType(card.id)}
                      className={`min-h-[96px] p-3 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-center transition cursor-pointer active:scale-[0.98] ${
                        isSelected
                          ? "bg-[#E10600]/15 border-[#E10600] text-white"
                          : "bg-[var(--surface-2)] dark:bg-white/[0.04] border-[var(--border)] dark:border-white/10 text-[var(--text-muted)] dark:text-neutral-300 hover:border-white/25"
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                          isSelected
                            ? "bg-[#E10600] border-[#E10600] text-white"
                            : "bg-[var(--surface-2)] dark:bg-white/[0.06] border-[var(--border)] dark:border-white/10 text-[#E10600]"
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-sm font-bold leading-tight text-white">
                        {card.title}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-300 leading-none tabular-nums">
                        {sportWeekStats ? `${sportWeekStats.distanceKm.toFixed(1)} km` : "0.0 km"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void handleStartNewSession(selectedActivityType)}
                className="w-full min-h-[50px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-transform active:scale-[0.99] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>
                  Start{" "}
                  {PRIMARY_SPORT_CARDS.find((c) => c.id === selectedActivityType)?.title || "Cardio"}
                </span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMoreSportsOpen(true)}
                  className="flex-1 min-h-[42px] rounded-full border border-[#E10600]/80 text-[#E10600] hover:bg-[#E10600]/10 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>More sports</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryFilter(selectedActivityType);
                    setActiveSection("history");
                  }}
                  aria-label="View selected sport history"
                  className="min-h-[42px] px-4 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/10 text-xs font-bold text-neutral-200 flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Stats</span>
                </button>
              </div>
            </section>

            {/* Your Activities + View History */}
            <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                  Your Activities
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryFilter("all");
                    setActiveSection("history");
                  }}
                  className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
                >
                  View History →
                </button>
              </div>

              {loadingInitial && activities.length === 0 ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
                </div>
              ) : activities.length === 0 ? (
                <div className="p-5 text-center rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.03] border border-dashed border-[var(--border)] dark:border-white/10 space-y-1.5">
                  <p className="text-sm font-bold text-[var(--text)] dark:text-white">No cardio sessions recorded yet</p>
                  <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400">
                    Tap Start on Run, Walk, Ride, or choose an indoor sport above to log your first session.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activities.slice(0, 5).map((act) => {
                    const cfg = getActivityConfig(act.activityType);
                    const Icon = getActivityIcon(act.activityType);
                    return (
                      <div
                        key={act.id}
                        onClick={() => setDetailActivity(act)}
                        className="p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/70 flex items-center justify-between gap-3 cursor-pointer transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: cfg.accentHex }}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-black truncate text-white">{act.title}</div>
                            <div className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-400 truncate">
                              {act.distanceKm.toFixed(2)} km · {formatDurationClock(act.movingTimeSec)} ·{" "}
                              {formatPace(act.avgPaceSecPerKm)} /km
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
                            {new Date(act.date).toLocaleDateString(undefined, {
                              month: "short",
                              day: "numeric"
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleOpenShareForRecord(act);
                            }}
                            aria-label="Share activity"
                            className="w-9 h-9 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/10 flex items-center justify-center text-[var(--text)] dark:text-white hover:text-[#E10600] cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick Access Training Modules (Preserving Analytics, Goals, Intervals, Programmes, Community) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveSection("analytics")}
                className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/60 text-left space-y-1 cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 text-[#E10600]" />
                <div className="text-xs font-black uppercase text-white">Analytics</div>
                <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 truncate">
                  {weeklySummary.totalDistanceKm.toFixed(1)} km (7d)
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("goals")}
                className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/60 text-left space-y-1 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-[#D4AF37]" />
                <div className="text-xs font-black uppercase text-white">Goals &amp; PRs</div>
                <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 truncate">
                  {personalRecords[0]?.valueDisplay || "View records"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("intervals")}
                className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/60 text-left space-y-1 cursor-pointer"
              >
                <Timer className="w-4 h-4 text-[#E10600]" />
                <div className="text-xs font-black uppercase text-white">Intervals</div>
                <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 truncate">Guided work/rest</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("programmes")}
                className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/60 text-left space-y-1 cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[#E10600]" />
                <div className="text-xs font-black uppercase text-white">Programmes</div>
                <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 truncate">
                  {programmes.length} published
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("community")}
                className="col-span-2 sm:col-span-2 p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600]/60 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-black uppercase text-white">Community Feed</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-0.5">
                    Public runs, rides, kudos &amp; leaderboards
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] dark:text-neutral-400" />
              </button>
            </div>
          </div>
        )}

        {/* =================================================================
            SUBVIEW: GUIDED CARDIO INTERVALS BUILDER
           ================================================================= */}
        {activeSection === "intervals" && (
          <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-5 space-y-5">
            <div className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-[0.18em] text-[#E10600] flex items-center gap-1.5">
                <Timer className="w-4 h-4" />
                <span>Synced With Universal Workout Timer</span>
              </div>
              <h2 className="text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                Guided Cardio Intervals Builder
              </h2>
              <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400">
                Configure work intervals and automatic rest recovery synced across rounds with audio cues.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                  Session Name
                </label>
                <input
                  type="text"
                  value={intervalName}
                  onChange={(e) => setIntervalName(e.target.value)}
                  placeholder="e.g. Boxer Jump Rope Intervals"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-bold text-[var(--text)] dark:text-white"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                  Modality
                </label>
                <select
                  value={intervalModality}
                  onChange={(e) => setIntervalModality(e.target.value as CardioActivityType)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-bold text-[var(--text)] dark:text-white"
                >
                  <option value="jump_rope">Jump Rope</option>
                  <option value="cardio_intervals">Cardio Intervals</option>
                  <option value="indoor_running">Indoor Running Sprints</option>
                  <option value="indoor_cycling">Indoor Cycling Sprints</option>
                  <option value="other_cardio">Other Conditioning</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                  Rounds
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={intervalRounds}
                  onChange={(e) => setIntervalRounds(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-mono font-black text-[var(--text)] dark:text-white"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                  Work Seconds
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={intervalWorkSec}
                  onChange={(e) => setIntervalWorkSec(Math.max(10, Number(e.target.value) || 30))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-mono font-black text-[var(--text)] dark:text-white"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                  Rest Seconds
                </label>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={intervalRestSec}
                  onChange={(e) => setIntervalRestSec(Math.max(5, Number(e.target.value) || 20))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-mono font-black text-[var(--text)] dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)] dark:border-white/10">
              <div className="text-xs font-mono text-[var(--text-muted)] dark:text-neutral-400">
                Total Session: ~{Math.ceil((intervalRounds * (intervalWorkSec + intervalRestSec)) / 60)} min ({intervalRounds} × {intervalWorkSec}s work / {intervalRestSec}s rest)
              </div>
              <button
                type="button"
                onClick={handleLaunchGuidedIntervals}
                className="min-h-[48px] px-6 rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Guided Intervals</span>
              </button>
            </div>
          </section>
        )}

        {/* =================================================================
            SUBVIEW: STRUCTURED CARDIO PROGRAMMES
           ================================================================= */}
        {activeSection === "programmes" && (
          <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                Structured Cardio Programmes
              </h2>
              <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400">
                Coach-curated cardio blocks published directly to the Cardio Center with guided timers.
              </p>
            </div>

            {programmesLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
              </div>
            ) : programmes.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-dashed border-[var(--border)] dark:border-white/10 space-y-2">
                <Zap className="w-8 h-8 text-[#E10600] mx-auto" />
                <p className="text-sm font-black uppercase text-[var(--text)] dark:text-white">
                  No Cardio Programmes Published Yet
                </p>
                <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 max-w-md mx-auto">
                  Use the Intervals Builder or Start a GPS cardio workout while your coach prepares structured programmes.
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3.5">
                {programmes.map((prog) => {
                  const cfg = getActivityConfig(prog.activityType);
                  const hasExercises = Array.isArray(prog.exercises) && prog.exercises.length > 0;
                  return (
                    <div
                      key={prog.id}
                      className="rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase text-[#E10600]">
                          <span>{cfg.label}</span>
                          <span>
                            {prog.durationMinutes} min · {prog.difficulty}
                          </span>
                        </div>
                        <h3 className="text-base font-black text-[var(--text)] dark:text-white">{prog.title}</h3>
                        {prog.description && (
                          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 line-clamp-2">
                            {prog.description}
                          </p>
                        )}
                        <div className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
                          {hasExercises
                            ? `${prog.exercises.length} Guided Drill${prog.exercises.length === 1 ? "" : "s"}`
                            : "No drills assigned yet"}
                        </div>
                      </div>

                      {hasExercises && (
                        <button
                          type="button"
                          onClick={() =>
                            startGuidedWorkout({
                              title: prog.title,
                              category: "cardio_intervals",
                              programId: prog.id,
                              workMode: "countdown",
                              exercises: prog.exercises.map((ex, idx) => ({
                                id: ex.id || `${prog.id}_ex_${idx}`,
                                name: ex.name,
                                sets: Number(ex.sets) || 3,
                                reps: ex.reps,
                                workSeconds: ex.workSeconds,
                                restSeconds: ex.restSeconds,
                                gifUrl: ex.gifUrl,
                                mediaUrl: ex.gifUrl
                              }))
                            })
                          }
                          className="min-h-[44px] w-full rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Launch Programme Timer</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =================================================================
            SUBVIEW: PAGINATED CARDIO HISTORY
           ================================================================= */}
        {activeSection === "history" && (
          <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-black uppercase tracking-tight">
                Cardio Activity History ({filteredHistory.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search title or notes..."
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text)] dark:text-white"
                />
                <select
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value as CardioActivityType | "all")}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-bold text-[var(--text)] dark:text-white"
                >
                  <option value="all">All Activities</option>
                  {CARDIO_ACTIVITY_LIST.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] text-xs text-neutral-400">
                No matching cardio activities found.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredHistory.map((act) => {
                  const cfg = getActivityConfig(act.activityType);
                  const Icon = getActivityIcon(act.activityType);
                  return (
                    <div
                      key={act.id}
                      onClick={() => setDetailActivity(act)}
                      className="p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600] flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: cfg.accentHex }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-black truncate">{act.title}</div>
                          <div className="text-xs font-mono text-[var(--text-muted)] dark:text-neutral-400">
                            {cfg.label} · {new Date(act.date).toLocaleDateString()} ·{" "}
                            {act.visibility === "public" ? "Public" : "Private"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-right font-mono">
                          <div className="text-sm font-black tabular-nums">
                            {act.distanceKm.toFixed(2)} km · {formatDurationClock(act.movingTimeSec)}
                          </div>
                          <div className="text-[11px] text-[#E10600]">
                            {formatPace(act.avgPaceSecPerKm)} /km · {act.caloriesBurned} kcal
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenShareForRecord(act);
                          }}
                          aria-label="Share activity graphic"
                          className="w-10 h-10 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/10 flex items-center justify-center hover:text-[#E10600] cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {hasMoreHistory && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMoreHistory()}
                    className="w-full min-h-[44px] rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-black uppercase cursor-pointer"
                  >
                    {loadingMore ? "Loading older activities..." : "Load More Activities"}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* =================================================================
            SUBVIEW: PERFORMANCE ANALYTICS & PACE ZONES
           ================================================================= */}
        {activeSection === "analytics" && (
          <CardioDashboardCharts
            uid={uid}
            activities={activities}
            paceProfile={paceProfile}
            onSavePaceProfile={async (next) => {
              await saveCardioPaceProfile(next);
              setPaceProfile(next);
              flashNotice("Pace zones calibrated and saved.");
            }}
          />
        )}

        {/* =================================================================
            SUBVIEW: PERSONAL RECORDS & CARDIO GOALS
           ================================================================= */}
        {activeSection === "goals" && (
          <div className="space-y-5">
            <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-black uppercase tracking-tight flex items-center gap-2">
                <Trophy className="w-5 h-5 text-[#D4AF37]" />
                <span>Personal Records Board</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {personalRecords.map((pr) => (
                  <div
                    key={pr.key}
                    onClick={() => {
                      const match = activities.find((a) => a.id === pr.activityId);
                      if (match) setDetailActivity(match);
                    }}
                    className={`p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 ${
                      pr.activityId ? "cursor-pointer hover:border-[#E10600]" : ""
                    }`}
                  >
                    <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-neutral-400 block">
                      {pr.label}
                    </span>
                    <span className="text-xl font-black font-mono text-[#E10600] tabular-nums mt-1 block">
                      {pr.valueDisplay}
                    </span>
                    {pr.activityTitle && (
                      <span className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate block mt-1">
                        {pr.activityTitle}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-5 space-y-5">
              <h2 className="text-base font-black uppercase tracking-tight flex items-center gap-2">
                <Target className="w-5 h-5 text-[#E10600]" />
                <span>Personal Cardio Goals</span>
              </h2>

              <form
                onSubmit={(e) => void handleCreateGoal(e)}
                className="p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 grid sm:grid-cols-5 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                    Goal Title
                  </label>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="e.g. Monthly 80K Running Target"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text)] dark:text-white"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                    Period &amp; Sport
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={goalPeriod}
                      onChange={(e) => setGoalPeriod(e.target.value as CardioGoal["period"])}
                      className="flex-1 min-h-[40px] px-2 rounded-xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text)] dark:text-white"
                    >
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                    <select
                      value={goalType}
                      onChange={(e) => setGoalType(e.target.value as CardioActivityType | "all")}
                      className="flex-1 min-h-[40px] px-2 rounded-xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text)] dark:text-white"
                    >
                      <option value="all">All</option>
                      {CARDIO_ACTIVITY_LIST.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 block mb-1">
                    Metric &amp; Target
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={goalMetric}
                      onChange={(e) => setGoalMetric(e.target.value as CardioGoal["metric"])}
                      className="flex-1 min-h-[40px] px-2 rounded-xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text)] dark:text-white"
                    >
                      <option value="distance_km">KM</option>
                      <option value="sessions">Sessions</option>
                      <option value="duration_min">Minutes</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      className="w-20 min-h-[40px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 text-xs font-mono text-[var(--text)] dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingGoal}
                  className="min-h-[40px] px-4 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Goal</span>
                </button>
              </form>

              {goalProgressList.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 text-center py-4">
                  Set a weekly or monthly distance, session, or time goal above.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {goalProgressList.map(({ goal, current, pct, achieved }) => (
                    <div
                      key={goal.id}
                      className="p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono uppercase text-[#E10600] font-bold">
                            {goal.period} ·{" "}
                            {goal.activityType === "all"
                              ? "All Cardio"
                              : getActivityConfig(goal.activityType).label}
                          </span>
                          <h3 className="text-sm font-black">{goal.title}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGoal(goal.id)}
                          aria-label="Delete goal"
                          className="p-1.5 text-[var(--text-muted)] dark:text-neutral-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono font-bold">
                        <span>
                          {current} / {goal.targetValue}{" "}
                          {goal.metric === "distance_km"
                            ? "km"
                            : goal.metric === "sessions"
                            ? "sessions"
                            : "mins"}
                        </span>
                        <span className={achieved ? "text-emerald-400" : "text-[#E10600]"}>
                          {achieved ? "Goal Achieved ✓" : `${pct}%`}
                        </span>
                      </div>

                      <div className="h-2.5 rounded-full bg-[var(--background)] dark:bg-[#0B0B0D] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            achieved ? "bg-emerald-500" : "bg-[#E10600]"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* =================================================================
            SUBVIEW: SOCIAL FITNESS COMMUNITY FEED (PUBLIC ONLY)
           ================================================================= */}
        {activeSection === "community" && (
          <CardioCommunityFeed
            uid={user?.uid}
            userDisplayName={displayName}
            userUsername={user?.username}
            userPhotoUrl={user?.photoURL}
            onInspectActivity={(act) => setDetailActivity(act)}
          />
        )}
      </div>

      {/* =================================================================
          MORE SPORTS BOTTOM SHEET
         ================================================================= */}
      {moreSportsOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setMoreSportsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-5 space-y-3 max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black uppercase tracking-tight">More Sports</h3>
              <button
                type="button"
                onClick={() => setMoreSportsOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {MORE_SPORTS_LIST.map((item) => {
                const Icon = getActivityIcon(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleStartNewSession(item.id)}
                    className="w-full p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.09] border border-[var(--border)] dark:border-white/10 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-[#E10600]/15 text-[#E10600] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="text-left">
                        <div className="text-sm font-bold text-white">{item.title}</div>
                        <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">{item.tag}</div>
                      </div>
                    </div>
                    <span className="px-3.5 py-1.5 rounded-full bg-[#E10600] text-white text-[11px] font-black uppercase">
                      Start
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          UPFRONT PERMISSION GATE MODALS (PROMPT / DENIED / GPS OFF)
         ================================================================= */}
      {permModal?.type === "prompt" && (
        <div className="fixed inset-0 z-[118] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Allow location to track your route
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              ALEXFITNESSHUB uses your GPS while tracking {getActivityConfig(permModal.sport).label.toLowerCase()} to map distance, splits, and elevation accurately.
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void handlePermissionModalAllow(permModal.sport)}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Allow Location
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalToIndoor(permModal.sport)}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
              <button
                type="button"
                onClick={() => setPermModal(null)}
                className="w-full min-h-[38px] text-[var(--text-muted)] dark:text-neutral-400 text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {permModal?.type === "denied" && (
        <div className="fixed inset-0 z-[118] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-red-500/40 p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#E10600]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                Location Permission Blocked
              </h3>
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">{permModal.message}</p>
            <div className="rounded-2xl bg-black/50 border border-[var(--border)] dark:border-white/10 p-3.5 space-y-2 text-[11px] text-neutral-300">
              <div>
                <strong className="text-white">Android Chrome:</strong> Site settings / tune icon → Permissions → Location → Allow.
              </div>
              <div>
                <strong className="text-white">iPhone Safari:</strong> Settings → Privacy &amp; Security → Location Services → Safari Websites → While Using.
              </div>
              <div>
                <strong className="text-white">Installed App:</strong> Phone Settings → Apps → ALEXFITNESSHUB → Permissions → Location → Allow.
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {isEmbeddedIframe() && typeof window !== "undefined" && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] rounded-full bg-white text-black text-xs font-black uppercase flex items-center justify-center"
                >
                  Open in a new tab
                </a>
              )}
              {isCapacitorNative() && (
                <button
                  type="button"
                  onClick={() => void openNativeLocationSettings()}
                  className="w-full min-h-[44px] rounded-full bg-white text-black text-xs font-black uppercase cursor-pointer"
                >
                  Open App Settings
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePermissionModalAllow(permModal.sport)}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalToIndoor(permModal.sport)}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
              <button
                type="button"
                onClick={() => setPermModal(null)}
                className="w-full min-h-[38px] text-[var(--text-muted)] dark:text-neutral-400 text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {permModal?.type === "gps_off" && (
        <div className="fixed inset-0 z-[118] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-amber-500/40 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Turn on device location (GPS)
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">{permModal.message}</p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleStartNewSession(permModal.sport)}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                I turned it on
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalToIndoor(permModal.sport)}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
              <button
                type="button"
                onClick={() => setPermModal(null)}
                className="w-full min-h-[38px] text-[var(--text-muted)] dark:text-neutral-400 text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {permModal?.type === "timeout" && (
        <div className="fixed inset-0 z-[118] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-amber-500/40 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              GPS Signal Timed Out
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">{permModal.message}</p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handlePermissionModalAllow(permModal.sport)}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => handleSwitchModalToIndoor(permModal.sport)}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
              <button
                type="button"
                onClick={() => setPermModal(null)}
                className="w-full min-h-[38px] text-[var(--text-muted)] dark:text-neutral-400 text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          MODALS & FULLSCREEN TRACKER OVERLAYS
         ================================================================= */}
      {liveTrackerOpen && (
        <LiveCardioTrackerModal
          uid={uid}
          userWeightKg={user?.weight || 72}
          initialActivityType={selectedActivityType}
          initialDraft={liveInitialDraft}
          onFinishSession={handleFinishLiveSession}
          onDiscard={() => {
            setLiveTrackerOpen(false);
            setLiveInitialDraft(null);
            setResumableActiveDraft(null);
          }}
        />
      )}

      {completionDraft && (
        <ActivityCompletionSheet
          uid={uid}
          userDisplayName={displayName}
          userUsername={user?.username}
          userPhotoUrl={user?.photoURL}
          userWeightKg={user?.weight || 72}
          draft={completionDraft}
          paceProfile={paceProfile}
          existingHistory={activities}
          onSaveActivity={handleSaveCompletedActivity}
          onCancelDiscard={() => {
            saveCompletionCardioDraft(uid, null);
            setCompletionDraft(null);
          }}
        />
      )}

      {detailActivity && (
        <CardioActivityDetailModal
          activity={detailActivity}
          allActivities={activities}
          isOwner={detailActivity.userId === uid || detailActivity.userId === user?.uid}
          onUpdateMetadata={handleUpdateActivityMetadata}
          onDelete={handleDeleteActivity}
          onOpenShare={(act, pts) => {
            setDetailActivity(null);
            setSharePayload({ activity: act, routePoints: pts });
          }}
          onClose={() => setDetailActivity(null)}
        />
      )}

      {sharePayload && (
        <CardioShareModal
          activity={sharePayload.activity}
          routePoints={sharePayload.routePoints}
          athleteName={displayName}
          onClose={() => setSharePayload(null)}
        />
      )}
    </div>
  );
}
