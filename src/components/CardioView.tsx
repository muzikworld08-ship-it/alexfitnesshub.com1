import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Award,
  BarChart3,
  Bike,
  CheckCircle2,
  Clock,
  CloudOff,
  Compass,
  Flame,
  Footprints,
  Gauge,
  History,
  Home,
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
  Zap
} from "lucide-react";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useApp } from "../context/AppContext";
import { GymPageBackdrop } from "./GymBackgroundStage";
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
  loadActiveCardioDraft,
  loadCompletionCardioDraft,
  saveActiveCardioDraft,
  saveCompletionCardioDraft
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

type CardioTabId =
  | "home"
  | "start"
  | "intervals"
  | "programmes"
  | "history"
  | "analytics"
  | "goals"
  | "community";

const CARDIO_TABS: Array<{ id: CardioTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "start", label: "Start", icon: Play },
  { id: "intervals", label: "Intervals", icon: Timer },
  { id: "programmes", label: "Programmes", icon: Zap },
  { id: "history", label: "History", icon: History },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "goals", label: "Goals & PRs", icon: Trophy },
  { id: "community", label: "Community", icon: Users }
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

export default function CardioView({ setView }: CardioViewProps) {
  const { user } = useApp();
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const uid = user?.uid || "guest";
  const displayName = user?.displayName || user?.email?.split("@")[0] || "ALEXFITNESSHUB Athlete";

  const [activeTab, setActiveTab] = useState<CardioTabId>("home");
  const [selectedActivityType, setSelectedActivityType] = useState<CardioActivityType>("running");
  const [modalityFilter, setModalityFilter] = useState<"all" | "outdoor" | "indoor">("all");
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
      await flushPendingCardioSyncQueue(user?.uid);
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

  const filteredModalities = useMemo(() => {
    if (modalityFilter === "outdoor") return CARDIO_ACTIVITY_LIST.filter((c) => c.usesGps);
    if (modalityFilter === "indoor") return CARDIO_ACTIVITY_LIST.filter((c) => !c.usesGps);
    return CARDIO_ACTIVITY_LIST;
  }, [modalityFilter]);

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
          category: "cardio_intervals",
        },
      ],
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
    try {
      const res = await flushPendingCardioSyncQueue(user?.uid);
      setPendingSyncCount(res.remainingCount);
      if (res.flushedCount > 0) {
        flashNotice(`Synced ${res.flushedCount} offline cardio session(s).`);
        await refreshAllCardioData();
      } else if (res.remainingCount === 0) {
        flashNotice("All cardio activities are synced with Cloud Firestore.");
      } else {
        flashNotice("Still waiting for network or authentication to complete cloud sync.");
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

  const handleStartNewSession = (type: CardioActivityType) => {
    setSelectedActivityType(type);
    setLiveInitialDraft(null);
    setLiveTrackerOpen(true);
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
    flashNotice(
      saveRes.synced
        ? "Activity saved & synced to Cloud Firestore!"
        : "Saved locally! Will auto-sync to Cloud Firestore when connected."
    );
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

  // Summaries & Records
  const allTimeTotals = useMemo(() => {
    const distance = activities.reduce((s, a) => s + (a.distanceKm || 0), 0);
    const movingSec = activities.reduce((s, a) => s + (a.movingTimeSec || 0), 0);
    const calories = activities.reduce((s, a) => s + (a.caloriesBurned || 0), 0);
    return {
      sessions: activities.length,
      distanceKm: Number(distance.toFixed(1)),
      movingSec,
      calories
    };
  }, [activities]);

  const weeklySummary = useMemo(
    () => summarizeCardioPeriod(activities, "week", "all"),
    [activities]
  );

  const monthlySummary = useMemo(
    () => summarizeCardioPeriod(activities, "month", "all"),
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

  return (
    <div className="min-h-screen w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 text-[#171717] dark:text-white transition-colors">
      <GymPageBackdrop tone="adaptive" />

      {/* Top Branded Header */}
      <header className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-[#E10600]">
            <Footprints className="w-4 h-4" />
            <span>ALEXFITNESSHUB GPS &amp; Endurance Performance</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
            Cardio &amp; GPS Command
          </h1>
          <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD]">
            Real-time outdoor route mapping, background GPS tracking, pace zones, personal records &amp; achievement sharing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => handleStartNewSession(selectedActivityType)}
            className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>Start Activity</span>
          </button>

          {setView && (
            <button
              type="button"
              onClick={() => setView("progress-tracker")}
              className="min-h-[46px] px-4 py-2 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
            >
              <Activity className="w-4 h-4 text-[#E10600]" />
              <span className="hidden sm:inline">Progress Hub</span>
            </button>
          )}
        </div>
      </header>

      {/* Interrupted Session Recovery Banner */}
      {resumableActiveDraft && !liveTrackerOpen && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black uppercase text-amber-900 dark:text-amber-200">
              Unfinished Live Cardio Recording Found
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {getActivityConfig(resumableActiveDraft.activityType).label} ·{" "}
              {resumableActiveDraft.distanceKm.toFixed(2)} km logged. Resume right where you left off.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                saveActiveCardioDraft(uid, null);
                setResumableActiveDraft(null);
              }}
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-amber-400/40 text-xs font-bold cursor-pointer"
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

      {/* Pending Offline Sync Queue Banner */}
      {pendingSyncCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-400/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
            <CloudOff className="w-4 h-4 text-sky-500 shrink-0" />
            <span>
              {pendingSyncCount} activity record(s) saved safely offline and queued for Cloud Firestore sync.
            </span>
          </div>
          <button
            type="button"
            disabled={syncingNow}
            onClick={() => void handleManualFlushSync()}
            className="min-h-[36px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? "animate-spin" : ""}`} />
            <span>{syncingNow ? "Syncing..." : "Sync Now"}</span>
          </button>
        </div>
      )}

      {bannerNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerNotice}</span>
        </div>
      )}

      {/* Mobile-Friendly Primary Navigation Strip */}
      <nav
        aria-label="Cardio system sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {CARDIO_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shrink-0 border transition cursor-pointer ${
                active
                  ? "bg-[#E10600] text-white border-[#E10600] shadow-xs"
                  : "bg-white dark:bg-[#1C1C1C] text-[#525252] dark:text-neutral-300 border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* =================================================================
          TAB 1: HOME DASHBOARD
         ================================================================= */}
      {activeTab === "home" && (
        <div className="space-y-5">
          {/* Lifetime + Weekly + Monthly KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                Total Distance
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {allTimeTotals.distanceKm} KM
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                Total Active Time
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {formatDurationClock(allTimeTotals.movingSec)}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                Total Sessions
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {allTimeTotals.sessions}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                Weekly Progress
              </span>
              <span className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block">
                {weeklySummary.totalDistanceKm.toFixed(1)} KM
              </span>
              <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
                {weeklySummary.sessionsCount} runs/rides (7d)
              </span>
            </div>

            <div className="col-span-2 lg:col-span-1 p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                Monthly Progress
              </span>
              <span className="text-2xl font-black font-mono text-[#E10600] tabular-nums mt-1 block">
                {monthlySummary.totalDistanceKm.toFixed(1)} KM
              </span>
              <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
                {monthlySummary.sessionsCount} sessions (30d)
              </span>
            </div>
          </div>

          {/* Quick-Start Activity Launcher Strip (All 10 Modalities + Indoor/Outdoor filter) */}
          <section className="bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-tight">
                Quick-Launch Activity Modality
              </h2>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "All (10)" },
                    { id: "outdoor", label: "Outdoor GPS" },
                    { id: "indoor", label: "Indoor" },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setModalityFilter(pill.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold uppercase tracking-wider border transition cursor-pointer ${
                      modalityFilter === pill.id
                        ? "bg-[#E10600] text-white border-[#E10600]"
                        : "bg-[#F7F7F7] dark:bg-[#151515] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#2A2A2A]"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {filteredModalities.map((cfg) => {
                const Icon = getActivityIcon(cfg.id);
                return (
                  <button
                    key={cfg.id}
                    type="button"
                    onClick={() => {
                      if (cfg.id === "cardio_intervals") {
                        setActiveTab("intervals");
                      } else {
                        handleStartNewSession(cfg.id);
                      }
                    }}
                    className="min-h-[64px] p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] hover:border-[#E10600] border border-[#E5E5E5] dark:border-[#2A2A2A] flex items-center gap-3 text-left transition cursor-pointer group"
                  >
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cfg.accentHex }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-black truncate group-hover:text-[#E10600]">
                        {cfg.label}
                      </div>
                      <div className="text-[10px] font-mono text-[#666666] dark:text-[#BDBDBD]">
                        {cfg.id === "cardio_intervals"
                          ? "Guided Timer"
                          : cfg.usesGps
                          ? "Live GPS"
                          : "Indoor Timer"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Active Goals & Top Personal Records Preview */}
          <div className="grid lg:grid-cols-2 gap-5">
            <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#E10600]" />
                  <span>Goals Progress</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("goals")}
                  className="text-xs font-bold text-[#E10600] cursor-pointer"
                >
                  Manage →
                </button>
              </div>
              {goalProgressList.length === 0 ? (
                <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] text-center space-y-2">
                  <p className="text-xs text-[#666666] dark:text-neutral-400">
                    No active cardio targets yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("goals")}
                    className="min-h-[38px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-bold cursor-pointer"
                  >
                    Create Weekly / Monthly Goal
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {goalProgressList.slice(0, 3).map(({ goal, current, pct, achieved }) => (
                    <div key={goal.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>
                          {goal.title} {achieved ? "✓" : ""}
                        </span>
                        <span className="font-mono">
                          {current} / {goal.targetValue}{" "}
                          {goal.metric === "distance_km"
                            ? "km"
                            : goal.metric === "sessions"
                            ? "sessions"
                            : "min"}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#EFEFEF] dark:bg-[#111] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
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

            <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#D4AF37]" />
                  <span>Personal Records</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab("goals")}
                  className="text-xs font-bold text-[#E10600] cursor-pointer"
                >
                  All 8 PRs →
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {personalRecords.slice(0, 4).map((pr) => (
                  <div
                    key={pr.key}
                    className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]"
                  >
                    <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                      {pr.label}
                    </span>
                    <span className="text-base font-black font-mono text-[#171717] dark:text-white tabular-nums">
                      {pr.valueDisplay}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Recent Activities */}
          <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-tight">Recent Activities</h2>
              {activities.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className="text-xs font-bold text-[#E10600] cursor-pointer"
                >
                  Full History ({activities.length}) →
                </button>
              )}
            </div>

            {loadingInitial && activities.length === 0 ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
              </div>
            ) : activities.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-dashed border-[#E5E5E5] dark:border-[#303030] space-y-2">
                <p className="text-sm font-bold">No cardio sessions recorded yet</p>
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                  Tap Start Activity above to record your first GPS run, walk, ride, or indoor session.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activities.slice(0, 5).map((act) => {
                  const cfg = getActivityConfig(act.activityType);
                  const Icon = getActivityIcon(act.activityType);
                  return (
                    <div
                      key={act.id}
                      onClick={() => setDetailActivity(act)}
                      className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: cfg.accentHex }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-black truncate flex items-center gap-2">
                            <span>{act.title}</span>
                            {act.syncState === "pending" && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 text-[9px] font-mono">
                                Queued
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-[#666666] dark:text-neutral-400">
                            {cfg.label} · {new Date(act.date).toLocaleDateString()} ·{" "}
                            {formatDurationClock(act.movingTimeSec)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-right">
                          <div className="text-sm font-black font-mono tabular-nums">
                            {act.distanceKm.toFixed(2)} km
                          </div>
                          <div className="text-[11px] font-mono text-[#E10600]">
                            {formatPace(act.avgPaceSecPerKm)} /km
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleOpenShareForRecord(act);
                          }}
                          aria-label="Share activity"
                          className="w-10 h-10 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center hover:text-[#E10600] cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================
          TAB 2: START ACTIVITY SELECTION SCREEN
         ================================================================= */}
      {activeTab === "start" && (
        <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-black uppercase tracking-tight">
              Choose Activity Configuration
            </h2>
            <p className="text-xs text-[#666666] dark:text-neutral-400">
              Outdoor modes activate live background-capable GPS &amp; route mapping. Indoor modes record continuous active time, calories &amp; manual distance.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CARDIO_ACTIVITY_LIST.map((cfg) => {
              const Icon = getActivityIcon(cfg.id);
              const active = selectedActivityType === cfg.id;
              return (
                <button
                  key={cfg.id}
                  type="button"
                  onClick={() => setSelectedActivityType(cfg.id)}
                  className={`p-4 rounded-2xl border text-left space-y-2.5 transition cursor-pointer ${
                    active
                      ? "bg-[#E10600]/10 border-[#E10600] shadow-xs"
                      : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                      style={{ backgroundColor: cfg.accentHex }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10 text-[10px] font-mono font-bold uppercase">
                      {cfg.usesGps ? "Outdoor GPS" : "Indoor"}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-black">{cfg.label}</div>
                    <p className="text-[11px] text-[#666666] dark:text-neutral-400 leading-snug mt-0.5">
                      {cfg.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => handleStartNewSession(selectedActivityType)}
              className="w-full sm:w-auto min-h-[52px] px-8 rounded-2xl bg-[#E10600] hover:bg-[#B80500] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            >
              <Play className="w-5 h-5 fill-white" />
              <span>
                Launch {getActivityConfig(selectedActivityType).label} Tracker
              </span>
            </button>
          </div>
        </section>
      )}

      {/* =================================================================
          TAB 2B: GUIDED CARDIO INTERVALS BUILDER
         ================================================================= */}
      {activeTab === "intervals" && (
        <section className="bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <div className="text-[11px] font-black uppercase tracking-[0.18em] text-[#E10600] flex items-center gap-1.5">
              <Timer className="w-4 h-4" />
              <span>Synced With Universal Workout Timer</span>
            </div>
            <h2 className="text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Guided Cardio Intervals Builder
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
              Configure work intervals and automatic rest recovery synced cleanly across rounds with audio cues.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1">
                Session Name
              </label>
              <input
                type="text"
                value={intervalName}
                onChange={(e) => setIntervalName(e.target.value)}
                placeholder="e.g. Boxer Jump Rope Intervals"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-bold text-[#171717] dark:text-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1">
                Modality
              </label>
              <select
                value={intervalModality}
                onChange={(e) => setIntervalModality(e.target.value as CardioActivityType)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-bold text-[#171717] dark:text-white"
              >
                <option value="jump_rope">Jump Rope</option>
                <option value="cardio_intervals">Cardio Intervals</option>
                <option value="indoor_running">Indoor Running Sprints</option>
                <option value="indoor_cycling">Indoor Cycling Sprints</option>
                <option value="other_cardio">Other Conditioning</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1">
                Rounds
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={intervalRounds}
                onChange={(e) => setIntervalRounds(Math.max(1, Number(e.target.value) || 1))}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-mono font-black text-[#171717] dark:text-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1">
                Work Seconds
              </label>
              <input
                type="number"
                min={10}
                max={300}
                value={intervalWorkSec}
                onChange={(e) => setIntervalWorkSec(Math.max(10, Number(e.target.value) || 30))}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-mono font-black text-[#171717] dark:text-white"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-[#BDBDBD] block mb-1">
                Rest Seconds
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={intervalRestSec}
                onChange={(e) => setIntervalRestSec(Math.max(5, Number(e.target.value) || 20))}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-mono font-black text-[#171717] dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E5E5] dark:border-[#2A2A2A]">
            <div className="text-xs font-mono text-[#666666] dark:text-[#BDBDBD]">
              Total Session: ~{Math.ceil((intervalRounds * (intervalWorkSec + intervalRestSec)) / 60)} min ({intervalRounds} × {intervalWorkSec}s work / {intervalRestSec}s rest)
            </div>
            <button
              type="button"
              onClick={handleLaunchGuidedIntervals}
              className="min-h-[48px] px-6 rounded-2xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Guided Intervals</span>
            </button>
          </div>
        </section>
      )}

      {/* =================================================================
          TAB 2C: ADMIN-PUBLISHED CARDIO PROGRAMMES
         ================================================================= */}
      {activeTab === "programmes" && (
        <section className="bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Structured Cardio Programmes
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
              Coach-curated cardio blocks published directly to the Cardio Center with guided timers.
            </p>
          </div>

          {programmesLoading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
            </div>
          ) : programmes.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] border border-dashed border-[#E5E5E5] dark:border-[#2A2A2A] space-y-2">
              <Zap className="w-8 h-8 text-[#E10600] mx-auto" />
              <p className="text-sm font-black uppercase text-[#171717] dark:text-white">
                No Cardio Programmes Published Yet
              </p>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] max-w-md mx-auto">
                Use the Intervals Builder or Start Activity GPS tracker while your coach prepares structured programmes.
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
                    className="rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase text-[#E10600]">
                        <span>{cfg.label}</span>
                        <span>
                          {prog.durationMinutes} min · {prog.difficulty}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-[#171717] dark:text-white">
                        {prog.title}
                      </h3>
                      {prog.description && (
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] line-clamp-2">
                          {prog.description}
                        </p>
                      )}
                      <div className="text-[11px] font-mono text-[#666666] dark:text-[#BDBDBD]">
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
                              mediaUrl: ex.gifUrl,
                            })),
                          })
                        }
                        className="min-h-[44px] w-full rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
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
          TAB 3: PAGINATED CARDIO HISTORY
         ================================================================= */}
      {activeTab === "history" && (
        <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 space-y-4">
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
                className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs"
              />
              <select
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value as CardioActivityType | "all")}
                className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold"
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
            <div className="p-8 text-center rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] text-xs text-[#666666] dark:text-neutral-400">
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
                    className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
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
                        <div className="text-xs font-mono text-[#666666] dark:text-neutral-400">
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
                        className="w-10 h-10 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center hover:text-[#E10600] cursor-pointer"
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
                  className="w-full min-h-[44px] rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-black uppercase cursor-pointer"
                >
                  {loadingMore ? "Loading older activities..." : "Load More Activities"}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* =================================================================
          TAB 4: PERFORMANCE ANALYTICS & PACE ZONES
         ================================================================= */}
      {activeTab === "analytics" && (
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
          TAB 5: PERSONAL RECORDS & CARDIO GOALS
         ================================================================= */}
      {activeTab === "goals" && (
        <div className="space-y-5">
          {/* All 8 Personal Records */}
          <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 space-y-4">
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
                  className={`p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] ${
                    pr.activityId ? "cursor-pointer hover:border-[#E10600]" : ""
                  }`}
                >
                  <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block">
                    {pr.label}
                  </span>
                  <span className="text-xl font-black font-mono text-[#E10600] tabular-nums mt-1 block">
                    {pr.valueDisplay}
                  </span>
                  {pr.activityTitle && (
                    <span className="text-[10px] text-[#666666] dark:text-neutral-400 truncate block mt-1">
                      {pr.activityTitle}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Create & Track Cardio Goals */}
          <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 space-y-5">
            <h2 className="text-base font-black uppercase tracking-tight flex items-center gap-2">
              <Target className="w-5 h-5 text-[#E10600]" />
              <span>Personal Cardio Goals</span>
            </h2>

            <form
              onSubmit={(e) => void handleCreateGoal(e)}
              className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] grid sm:grid-cols-5 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block mb-1">
                  Goal Title
                </label>
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Monthly 80K Running Target"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block mb-1">
                  Period &amp; Sport
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={goalPeriod}
                    onChange={(e) => setGoalPeriod(e.target.value as CardioGoal["period"])}
                    className="flex-1 min-h-[40px] px-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                  <select
                    value={goalType}
                    onChange={(e) => setGoalType(e.target.value as CardioActivityType | "all")}
                    className="flex-1 min-h-[40px] px-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs"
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
                <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block mb-1">
                  Metric &amp; Target
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={goalMetric}
                    onChange={(e) => setGoalMetric(e.target.value as CardioGoal["metric"])}
                    className="flex-1 min-h-[40px] px-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs"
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
                    className="w-20 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono"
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
              <p className="text-xs text-[#666666] dark:text-neutral-400 text-center py-4">
                Set a weekly or monthly distance, session, or time goal above.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {goalProgressList.map(({ goal, current, pct, achieved }) => (
                  <div
                    key={goal.id}
                    className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#E10600] font-bold">
                          {goal.period} · {goal.activityType === "all" ? "All Cardio" : getActivityConfig(goal.activityType).label}
                        </span>
                        <h3 className="text-sm font-black">{goal.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteGoal(goal.id)}
                        aria-label="Delete goal"
                        className="p-1.5 text-neutral-400 hover:text-red-500 cursor-pointer"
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
                      <span className={achieved ? "text-emerald-500" : "text-[#E10600]"}>
                        {achieved ? "Goal Achieved ✓" : `${pct}%`}
                      </span>
                    </div>

                    <div className="h-2.5 rounded-full bg-white dark:bg-[#0B0B0D] overflow-hidden">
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
          TAB 6: SOCIAL FITNESS COMMUNITY FEED (PUBLIC ONLY)
         ================================================================= */}
      {activeTab === "community" && (
        <CardioCommunityFeed
          uid={user?.uid}
          userDisplayName={displayName}
          userPhotoUrl={user?.photoURL}
          onInspectActivity={(act) => setDetailActivity(act)}
        />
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
