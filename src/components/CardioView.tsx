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
  Home,
  Loader2,
  Lock,
  Map as MapIcon,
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
  User as UserIcon,
  Users,
  X,
  Zap
} from "lucide-react";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useApp } from "../context/AppContext";
import ModuleShell, { syncModuleRouteUrl, type ModuleNavItem } from "./ModuleShell";
import { setCardioLiveActive } from "../utils/workoutFocusSignal";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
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
  buildCompletionDraftFromActivityDraft,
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
  clearActiveCardioDraftAsync,
  isEmbeddedIframe,
  loadActiveCardioDraft,
  loadActiveCardioDraftAsync,
  loadCompletionCardioDraft,
  openNativeLocationSettings,
  requestLocationPermission,
  saveCompletionCardioDraft,
  subscribeLocationPermissionChange
} from "../platform/nativeLocation";
import { APP_STATE_CHANGE_EVENT, NETWORK_STATUS_EVENT } from "../platform/nativeBridge";
import {
  deleteCardioActivityById,
  deleteCardioGoal,
  flushPendingCardioSyncQueue,
  getCachedCardioActivities,
  getPendingSyncQueue,
  getPendingSyncQueueAsync,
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
import CardioRouteMap from "./cardio/CardioRouteMap";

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

type CardioTabId = "home" | "maps" | "workout" | "groups" | "you";

type CardioSectionId =
  | "main"
  | "intervals"
  | "programmes"
  | "history"
  | "analytics"
  | "goals"
  | "community";

const CARDIO_NAV_ITEMS: ModuleNavItem[] = [
  { id: "home", label: "Track", icon: Footprints, route: "/cardio/home" },
  { id: "maps", label: "Maps", icon: MapIcon, route: "/cardio/maps" },
  { id: "workout", label: "Workout", icon: Timer, route: "/cardio/workout" },
  { id: "you", label: "You", icon: UserIcon, route: "/cardio/you" }
];

const CARDIO_TAB_ORDER: Record<CardioTabId, number> = {
  home: 0,
  maps: 1,
  workout: 2,
  groups: 3,
  you: 4
};

function resolveCardioTabFromPath(pathname: string): CardioTabId {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === "/cardio/maps") return "maps";
  if (normalized === "/cardio/workout") return "workout";
  if (normalized === "/cardio/groups") return "groups";
  if (normalized === "/cardio/you") return "you";
  return "home";
}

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

export default function CardioView({ setView }: CardioViewProps) {
  const { user } = useApp();
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const uid = user?.uid || "guest";
  const displayName = formatAthleteHandle(user, "ALEXFITNESSHUB Athlete");

  const [activeTab, setActiveTab] = useState<CardioTabId>(() => {
    if (typeof window === "undefined") return "home";
    const norm = window.location.pathname.replace(/\/+$/, "");
    if (norm.startsWith("/cardio/")) return resolveCardioTabFromPath(norm);
    try {
      const saved = window.sessionStorage.getItem("afh_subtab_cardio") as CardioTabId | null;
      if (saved && saved in CARDIO_TAB_ORDER) return saved;
    } catch {}
    return resolveCardioTabFromPath(window.location.pathname);
  });
  const [cardioFocus, setCardioFocus] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(`afh_cardio_focus_${user?.uid || "guest"}`) || "";
    } catch {
      return "";
    }
  });
  const [profileShareMsg, setProfileShareMsg] = useState<string>("");
  const [slideDir, setSlideDir] = useState<number>(1);
  const [activeSection, setActiveSection] = useState<CardioSectionId>("main");
  const [youSubTab, setYouSubTab] = useState<"analytics" | "goals" | "history">("analytics");
  const [workoutSubTab, setWorkoutSubTab] = useState<"sports" | "intervals" | "programmes">("sports");
  const [latestRoutePoints, setLatestRoutePoints] = useState<GpsRoutePoint[]>([]);
  const [selectedMapActivityId, setSelectedMapActivityId] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState<boolean>(false);
  const [selectedActivityType, setSelectedActivityType] = useState<CardioActivityType>("running");
  const [moreSportsOpen, setMoreSportsOpen] = useState<boolean>(false);
  const [permModal, setPermModal] = useState<PermissionGateModalState>(null);

  const handleCardioTabNavigate = useCallback(
    (item: ModuleNavItem) => {
      if (item.id === "main-home") {
        if (setView) {
          setView("home");
        } else {
          triggerAppBack();
        }
        return;
      }
      const nextTab = item.id as CardioTabId;
      if (nextTab === activeTab && activeSection === "main") {
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(`afh_scroll_cardio_${activeTab}`, String(Math.round(window.scrollY)));
          window.sessionStorage.setItem("afh_subtab_cardio", nextTab);
        } catch {}
      }
      setSlideDir(CARDIO_TAB_ORDER[nextTab] >= CARDIO_TAB_ORDER[activeTab] ? 1 : -1);
      setActiveTab(nextTab);
      setActiveSection("main");
      syncModuleRouteUrl(item.route, { view: "cardio", cardioTab: nextTab }, true);
    },
    [activeTab, activeSection, setView]
  );

  const switchCardioTab = useCallback(
    (tabId: CardioTabId) => {
      const item = CARDIO_NAV_ITEMS.find((n) => n.id === tabId);
      if (item) handleCardioTabNavigate(item);
    },
    [handleCardioTabNavigate]
  );

  useEffect(() => {
    if (typeof window === "undefined" || activeSection !== "main") return;
    try {
      const savedY = Number(window.sessionStorage.getItem(`afh_scroll_cardio_${activeTab}`));
      if (Number.isFinite(savedY) && savedY > 0) {
        const t = window.setTimeout(() => window.scrollTo({ top: savedY, behavior: "auto" }), 90);
        return () => window.clearTimeout(t);
      }
    } catch {}
    return undefined;
  }, [activeTab, activeSection]);

  useEffect(() => {
    if (activeSection !== "main" || activeTab === "home") return;
    return registerOverlayBackHandler("cardio-subtab", () => {
      switchCardioTab("home");
      return true;
    });
  }, [activeSection, activeTab, switchCardioTab]);

  useEffect(() => {
    const onPopState = () => {
      const next = resolveCardioTabFromPath(window.location.pathname);
      setActiveTab((prev) => {
        if (prev !== next) {
          setSlideDir(CARDIO_TAB_ORDER[next] >= CARDIO_TAB_ORDER[prev] ? 1 : -1);
        }
        return next;
      });
      setActiveSection("main");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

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
  const [permissionPregranted, setPermissionPregranted] = useState<boolean>(false);

  const [detailActivity, setDetailActivity] = useState<CardioActivityRecord | null>(null);
  const [sharePayload, setSharePayload] = useState<{
    activity: CardioActivityRecord;
    routePoints?: GpsRoutePoint[];
  } | null>(null);

  // History Filters
  const [historyFilter, setHistoryFilter] = useState<CardioActivityType | "all">("all");
  const [historySearch, setHistorySearch] = useState<string>("");
  const [historyVisibleCount, setHistoryVisibleCount] = useState<number>(15);

  useEffect(() => {
    setHistoryVisibleCount(15);
  }, [historyFilter, historySearch]);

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
      const [pageRes, loadedGoals, loadedPace, asyncPending] = await Promise.all([
        loadUserCardioActivitiesPage(uid, 25),
        loadCardioGoals(uid),
        loadCardioPaceProfile(uid),
        getPendingSyncQueueAsync(uid)
      ]);
      setActivities(pageRes.items);
      setLastDoc(pageRes.lastDoc);
      setHasMoreHistory(pageRes.hasMore);
      setGoals(loadedGoals);
      setPaceProfile(loadedPace);
      setPendingSyncCount(Math.max(getPendingSyncQueue(uid).length, asyncPending.length));
    } finally {
      setLoadingInitial(false);
    }
  }, [uid, user?.uid]);

  useEffect(() => {
    setResumableActiveDraft(loadActiveCardioDraft(uid));
    setCompletionDraft(loadCompletionCardioDraft(uid));
    let active = true;
    void loadActiveCardioDraftAsync(uid).then((asyncDraft) => {
      if (!active || !asyncDraft) return;
      setResumableActiveDraft(asyncDraft);
      try {
        const pendingAction = sessionStorage.getItem("afh_cardio_recovery_action");
        if (pendingAction === "resume") {
          sessionStorage.removeItem("afh_cardio_recovery_action");
          setSelectedActivityType(asyncDraft.activityType);
          setLiveInitialDraft(asyncDraft);
          setLiveTrackerOpen(true);
        } else if (pendingAction === "finish") {
          sessionStorage.removeItem("afh_cardio_recovery_action");
          const completion = buildCompletionDraftFromActivityDraft(asyncDraft);
          void clearActiveCardioDraftAsync(uid);
          setResumableActiveDraft(null);
          saveCompletionCardioDraft(uid, completion);
          setCompletionDraft(completion);
        }
      } catch {
        // ignore storage errors
      }
    });
    void refreshAllCardioData();
    return () => {
      active = false;
    };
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
      if (nextState === "granted") {
        setSelectedActivityType(permModal.sport);
        setLiveInitialDraft(null);
        setPermissionPregranted(true);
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

  // Load GPS route points when viewing the Maps tab
  useEffect(() => {
    if (activeTab !== "maps") return;
    const candidate =
      (selectedMapActivityId
        ? activities.find((a) => a.id === selectedMapActivityId)
        : undefined) ||
      activities.find((a) => a.routePointCount > 1 || a.routePreview.length >= 2) ||
      activities[0];
    if (!candidate) {
      setLatestRoutePoints([]);
      return;
    }
    let active = true;
    const skipRemote =
      candidate.isManualOrIndoor === true ||
      (candidate.routePointCount || 0) <= 0 ||
      candidate.syncState === "pending";
    setMapLoading(true);
    loadActivityRoutePoints(candidate.id, { skipRemote })
      .then((pts) => {
        if (active) setLatestRoutePoints(pts || []);
      })
      .catch(() => {
        if (active) setLatestRoutePoints([]);
      })
      .finally(() => {
        if (active) setMapLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, selectedMapActivityId, activities, user?.uid]);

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

  // Automatic background queue flush when back online or resumed on Capacitor/Web
  useEffect(() => {
    const handleOnline = async () => {
      if (!user?.uid) return;
      const res = await flushPendingCardioSyncQueue(user.uid);
      setPendingSyncCount(res.remainingCount);
      if (res.flushedCount > 0) {
        flashNotice(`Synced ${res.flushedCount} queued run(s) to Cloud Firestore.`);
        void refreshAllCardioData();
      }
    };
    const handleNativeNetwork = (ev: Event) => {
      const detail = (ev as CustomEvent<{ connected?: boolean }>).detail;
      if (detail?.connected) {
        void handleOnline();
      }
    };
    const handleAppActive = (ev: Event) => {
      const detail = (ev as CustomEvent<{ isActive?: boolean }>).detail;
      if (detail?.isActive && (typeof navigator === "undefined" || navigator.onLine)) {
        void handleOnline();
      }
    };
    const handleExternalUpdate = () => {
      void refreshAllCardioData();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener(NETWORK_STATUS_EVENT, handleNativeNetwork as EventListener);
    window.addEventListener(APP_STATE_CHANGE_EVENT, handleAppActive as EventListener);
    window.addEventListener("afh:cardio-updated", handleExternalUpdate);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener(NETWORK_STATUS_EVENT, handleNativeNetwork as EventListener);
      window.removeEventListener(APP_STATE_CHANGE_EVENT, handleAppActive as EventListener);
      window.removeEventListener("afh:cardio-updated", handleExternalUpdate);
    };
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

  const openTrackerDirectly = (type: CardioActivityType, pregranted = false) => {
    setSelectedActivityType(type);
    setLiveInitialDraft(null);
    setPermissionPregranted(pregranted);
    setPermModal(null);
    setMoreSportsOpen(false);
    setLiveTrackerOpen(true);
  };

  const handleStartNewSession = async (type: CardioActivityType) => {
    setMoreSportsOpen(false);
    const cfg = getActivityConfig(type);
    if (!cfg.usesGps) {
      openTrackerDirectly(type, false);
      return;
    }

    const permStatus = await checkLocationPermissionStatus();
    if (permStatus.state === "granted") {
      if (permStatus.isCoarseOnly) {
        await requestLocationPermission();
      }
      openTrackerDirectly(type, true);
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
      openTrackerDirectly(sport, true);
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

  const handleFinishInterruptedSession = () => {
    if (!resumableActiveDraft) return;
    const completion = buildCompletionDraftFromActivityDraft(resumableActiveDraft);
    void clearActiveCardioDraftAsync(uid);
    setResumableActiveDraft(null);
    saveCompletionCardioDraft(uid, completion);
    setCompletionDraft(completion);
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
    const skipRemote =
      act.isManualOrIndoor === true ||
      (act.routePointCount || 0) <= 0 ||
      act.syncState === "pending";
    const pts = await loadActivityRoutePoints(act.id, { skipRemote });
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

  const cardioHeaderTitle = useMemo(() => {
    if (activeSection !== "main") return sectionTitle;
    switch (activeTab) {
      case "maps":
        return "Maps";
      case "workout":
        return "Cardio Workout";
      case "groups":
        return "Groups";
      case "you":
        return "You";
      default:
        return "Cardio";
    }
  }, [activeSection, activeTab, sectionTitle]);

  const mapActivities = useMemo(
    () => activities.filter((a) => a.routePointCount > 1 || a.routePreview.length >= 2),
    [activities]
  );

  const mapSelectedActivity = useMemo(
    () =>
      (selectedMapActivityId
        ? activities.find((a) => a.id === selectedMapActivityId)
        : undefined) || mapActivities[0] || activities[0] || null,
    [activities, mapActivities, selectedMapActivityId]
  );

  const handleBackToMainSite = () => {
    if (activeSection !== "main") {
      setActiveSection("main");
      return;
    }
    if (activeTab !== "home") {
      switchCardioTab("home");
      return;
    }
    triggerAppBack();
  };

  return (
    <ModuleShell
      title={cardioHeaderTitle}
      subtitle="Cardio Center"
      onBackToMain={handleBackToMainSite}
      backLabel={activeSection !== "main" ? "Back" : "Back to main site"}
      navItems={CARDIO_NAV_ITEMS}
      activeId={activeTab}
      onNavigate={handleCardioTabNavigate}
      transitionKey={activeSection !== "main" ? `sec-${activeSection}` : activeTab}
      direction={slideDir}
      hideBottomNav={liveTrackerOpen}
      headerRight={
        <button
          type="button"
          onClick={() => {
            setYouSubTab("history");
            setHistoryFilter("all");
            switchCardioTab("you");
          }}
          aria-label="Open activity history"
          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white cursor-pointer"
        >
          <History className="w-4 h-4" />
        </button>
      }
    >
      <div className="max-w-3xl mx-auto px-3.5 sm:px-5 py-4 space-y-4 w-full">
        {/* Interrupted Session Recovery Banner */}
        {resumableActiveDraft && !liveTrackerOpen && (
          <div className="p-3.5 rounded-2xl bg-[var(--warning)]/10 border border-[var(--warning)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black uppercase text-[var(--fg)]">
                Unfinished Run Found
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                {getActivityConfig(resumableActiveDraft.activityType).label} ·{" "}
                {resumableActiveDraft.distanceKm.toFixed(2)} km ·{" "}
                {formatDurationClock(Math.floor((resumableActiveDraft.accumulatedMovingMs || 0) / 1000))}
                {resumableActiveDraft.points.length > 0
                  ? ` · ${resumableActiveDraft.points.length} GPS pts`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void clearActiveCardioDraftAsync(uid);
                  setResumableActiveDraft(null);
                }}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleFinishInterruptedSession}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--primary)] text-xs font-black uppercase text-[var(--primary)] cursor-pointer"
              >
                Finish
              </button>
              <button
                type="button"
                onClick={handleResumeInterruptedSession}
                className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase cursor-pointer"
              >
                Resume
              </button>
            </div>
          </div>
        )}

        {/* Slim 1-Line Offline Queue / Sync Error Banner */}
        {(pendingSyncCount > 0 || syncError) && (
          <div
            className={`px-4 py-2.5 rounded-2xl bg-[var(--surface)] border flex items-center justify-between gap-3 ${
              syncError ? "border-[var(--primary)]/50" : "border-amber-500/40"
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--fg)] min-w-0">
              <CloudOff
                className={`w-4 h-4 shrink-0 ${syncError ? "text-[var(--primary)]" : "text-amber-500"}`}
              />
              <span className="line-clamp-2">
                {syncError || `${pendingSyncCount} run(s) Waiting to sync automatically when online.`}
              </span>
            </div>
            <button
              type="button"
              disabled={syncingNow}
              onClick={() => void handleManualFlushSync()}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? "animate-spin" : ""}`} />
              <span>{syncingNow ? "Syncing..." : "Sync Now"}</span>
            </button>
          </div>
        )}

        {bannerNotice && (
          <div className="p-3.5 rounded-2xl bg-[var(--success)]/15 border border-[var(--success)]/40 text-[var(--success)] text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerNotice}</span>
          </div>
        )}

        {/* =================================================================
            TAB 1: HOME — Summary, Privacy Notice & Recent Activities
           ================================================================= */}
        {activeSection === "main" && activeTab === "home" && (
          <div className="space-y-4">
            {/* Weekly Overview + Start Workout CTA */}
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    Last 7 Days
                  </p>
                  <h2 className="text-2xl font-black tracking-tight text-[var(--fg)] tabular-nums mt-0.5">
                    {weeklySummary.totalDistanceKm.toFixed(1)} km
                  </h2>
                  <p className="text-xs text-[var(--fg-muted)] mt-0.5 tabular-nums">
                    {weeklySummary.sessionsCount} session{weeklySummary.sessionsCount === 1 ? "" : "s"} ·{" "}
                    {formatDurationClock(weeklySummary.totalMovingSec)} moving
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchCardioTab("workout")}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start</span>
                </button>
              </div>

              <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5 text-[11px] text-[var(--fg-muted)]">
                <Lock className="w-3.5 h-3.5 text-[var(--success)] shrink-0 mt-0.5" />
                <span>
                  Privacy default: new activities save as <strong className="text-[var(--fg)]">Private</strong>. If shared publicly, the first &amp; last 150m of your GPS route are hidden.
                </span>
              </div>
            </section>

            {/* Your Activities */}
            <section className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                  Recent Activities
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryFilter("all");
                    setYouSubTab("history");
                    switchCardioTab("you");
                  }}
                  className="text-xs font-bold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  View History →
                </button>
              </div>

              {loadingInitial && activities.length === 0 ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
                </div>
              ) : activities.length === 0 ? (
                <div className="p-5 text-center rounded-2xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] space-y-1.5">
                  <p className="text-sm font-bold text-[var(--fg)]">No cardio sessions recorded yet</p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Open Workout to choose Run, Walk, Ride, or an indoor sport and log your first session.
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
                        className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)]/70 flex items-center justify-between gap-3 cursor-pointer transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: cfg.accentHex }}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold truncate text-[var(--fg)]">{act.title}</span>
                              {act.syncState === "pending" && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[9px] font-mono font-bold uppercase shrink-0">
                                  Waiting to sync
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--fg-muted)] truncate tabular-nums">
                              {act.distanceKm.toFixed(2)} km · {formatDurationClock(act.movingTimeSec)} ·{" "}
                              {formatPace(act.avgPaceSecPerKm)} /km
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono text-[var(--fg-muted)]">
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
                            className="w-9 h-9 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] hover:text-[var(--primary)] cursor-pointer"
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

            {/* Quick Access Training Modules */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setYouSubTab("analytics");
                  switchCardioTab("you");
                }}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/60 text-left space-y-1 cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 text-[var(--primary)]" />
                <div className="text-xs font-black uppercase text-[var(--fg)]">Analytics</div>
                <div className="text-[11px] text-[var(--fg-muted)] truncate tabular-nums">
                  {weeklySummary.totalDistanceKm.toFixed(1)} km (7d)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setYouSubTab("goals");
                  switchCardioTab("you");
                }}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/60 text-left space-y-1 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-[var(--warning)]" />
                <div className="text-xs font-black uppercase text-[var(--fg)]">Goals &amp; PRs</div>
                <div className="text-[11px] text-[var(--fg-muted)] truncate">
                  {personalRecords[0]?.valueDisplay || "View records"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkoutSubTab("intervals");
                  switchCardioTab("workout");
                }}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/60 text-left space-y-1 cursor-pointer"
              >
                <Timer className="w-4 h-4 text-[var(--primary)]" />
                <div className="text-xs font-black uppercase text-[var(--fg)]">Workout</div>
                <div className="text-[11px] text-[var(--fg-muted)] truncate">Guided work/rest</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWorkoutSubTab("programmes");
                  switchCardioTab("workout");
                }}
                className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/60 text-left space-y-1 cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[var(--primary)]" />
                <div className="text-xs font-black uppercase text-[var(--fg)]">Programmes</div>
                <div className="text-[11px] text-[var(--fg-muted)] truncate">
                  {programmes.length} published
                </div>
              </button>
            </div>

            {/* Cardio Focus Preference */}
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Your Cardio Focus
                  </h3>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    {cardioFocus
                      ? `Current focus: ${cardioFocus}`
                      : "Pick what you are training toward"}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {["Build fitness", "Train for an event", "Stay active", "Recover"].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setCardioFocus(opt);
                      try {
                        window.localStorage.setItem(`afh_cardio_focus_${user?.uid || "guest"}`, opt);
                      } catch {
                        // Ignore storage restrictions
                      }
                    }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                      cardioFocus === opt
                        ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                        : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </section>

            {/* Honest Notifications & Suggestions Strip */}
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-1.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                Notifications &amp; Suggested
              </h3>
              <p className="text-xs text-[var(--fg-muted)]">
                You are all caught up. Activity notifications and suggested challenges will appear here once published.
              </p>
            </section>
          </div>
        )}

        {/* =================================================================
            TAB 2: MAPS — Recorded Route Viewer & Honest Capability Notes
           ================================================================= */}
        {activeSection === "main" && activeTab === "maps" && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                    Route Map
                  </h2>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Saved outdoor routes and recorded GPS tracks
                  </p>
                </div>
                {mapActivities.length > 0 && (
                  <select
                    value={mapSelectedActivity?.id || ""}
                    onChange={(e) => setSelectedMapActivityId(e.target.value || null)}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] max-w-[200px]"
                  >
                    {mapActivities.map((act) => (
                      <option key={act.id} value={act.id}>
                        {act.title} ({act.distanceKm.toFixed(1)} km)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {mapLoading ? (
                <div className="h-64 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
                </div>
              ) : latestRoutePoints.length >= 2 ? (
                <div className="rounded-2xl overflow-hidden border border-[var(--line)]">
                  <CardioRouteMap
                    points={latestRoutePoints}
                    heightClassName="h-72 sm:h-96"
                    showControls
                  />
                </div>
              ) : (
                <div className="p-6 text-center rounded-2xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] space-y-2">
                  <MapIcon className="w-8 h-8 text-[var(--primary)] mx-auto" />
                  <p className="text-sm font-bold text-[var(--fg)]">No GPS route recorded yet</p>
                  <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
                    Start an outdoor Run, Walk, or Ride from the Workout tab to record and inspect your route here.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchCardioTab("workout")}
                    className="mt-2 min-h-[42px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Open Workout</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {/* =================================================================
            TAB 3: WORKOUT — Vertical Run/Walk/Ride/More Sports + Intervals/Programmes
           ================================================================= */}
        {activeSection === "main" && activeTab === "workout" && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              {(
                [
                  { id: "sports", label: "Sports" },
                  { id: "intervals", label: "Intervals" },
                  { id: "programmes", label: "Programmes" }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setWorkoutSubTab(t.id)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer ${
                    workoutSubTab === t.id
                      ? "bg-[var(--primary)] text-white"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {workoutSubTab === "sports" && (
              <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
                <div className="space-y-2" role="radiogroup" aria-label="Choose cardio activity">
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
                        className={`w-full min-h-[68px] px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition cursor-pointer active:scale-[0.99] ${
                          isSelected
                            ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                            : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/40"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${
                              isSelected
                                ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                                : "bg-[var(--surface)] border-[var(--line)] text-[var(--primary)]"
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-black text-[var(--fg)] leading-tight">
                              {card.title}
                            </div>
                            <div className="text-[11px] text-[var(--fg-muted)] truncate mt-0.5">
                              {card.subtitle}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-bold text-[var(--fg-muted)] tabular-nums shrink-0">
                          {sportWeekStats ? `${sportWeekStats.distanceKm.toFixed(1)} km` : "0.0 km"}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setMoreSportsOpen(true)}
                    className="w-full min-h-[54px] px-4 py-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] hover:border-[var(--primary)]/50 flex items-center justify-between gap-3 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--primary)] flex items-center justify-center shrink-0">
                        <Plus className="w-5 h-5" />
                      </span>
                      <div>
                        <div className="text-sm font-bold text-[var(--fg)] leading-tight">
                          More Sports
                        </div>
                        <div className="text-[11px] text-[var(--fg-muted)]">
                          Hiking, Trail Run, Indoor Run, Cycling, Jump Rope &amp; more
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleStartNewSession(selectedActivityType)}
                  className="w-full min-h-[50px] rounded-full bg-[var(--primary)] hover:opacity-90 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-transform active:scale-[0.99] cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>
                    Start{" "}
                    {PRIMARY_SPORT_CARDS.find((c) => c.id === selectedActivityType)?.title || "Cardio"}
                  </span>
                </button>
              </section>
            )}
          </div>
        )}

        {/* =================================================================
            TAB 4: GROUPS — Public Community Feed & Honest Empty Notes
           ================================================================= */}
        {activeSection === "main" && activeTab === "groups" && (
          <div className="space-y-4">
            <CardioCommunityFeed
              uid={user?.uid}
              userDisplayName={displayName}
              userUsername={user?.username}
              userPhotoUrl={user?.photoURL}
              onInspectActivity={(act) => setDetailActivity(act)}
            />

            {/* Clubs, Events & Group Challenges (Honest Empty States) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  title: "Clubs",
                  body: "No clubs created yet. Local running & cycling clubs will appear once enabled."
                },
                {
                  title: "Events & Races",
                  body: "No upcoming community races published right now."
                },
                {
                  title: "Group Challenges",
                  body: "Member-created group challenges are not available yet."
                }
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl bg-[var(--surface)] border border-dashed border-[var(--line)] p-4 space-y-1"
                >
                  <p className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    {card.title}
                  </p>
                  <p className="text-[11px] text-[var(--fg-muted)] leading-relaxed">
                    {card.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* =================================================================
            TAB 5: YOU — Profile, Analytics, Goals & PRs, Activity History
           ================================================================= */}
        {activeSection === "main" && activeTab === "you" && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--fg)] truncate">{displayName}</p>
                <p className="text-xs text-[var(--fg-muted)] truncate">
                  {user?.username ? `@${user.username}` : "AlexFitnessHub athlete"}
                </p>
                {profileShareMsg && (
                  <p className="text-[11px] font-semibold text-[var(--success)] mt-0.5">
                    {profileShareMsg}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  const text = `${displayName} on AlexFitnessHub (${weeklySummary.totalDistanceKm.toFixed(1)} km in the last 7 days)`;
                  try {
                    if (typeof navigator !== "undefined" && navigator.share) {
                      await navigator.share({ title: "AlexFitnessHub Profile", text });
                      return;
                    }
                    if (typeof navigator !== "undefined" && navigator.clipboard) {
                      await navigator.clipboard.writeText(text);
                      setProfileShareMsg("Profile summary copied");
                      window.setTimeout(() => setProfileShareMsg(""), 2500);
                    }
                  } catch {
                    // User dismissed share sheet
                  }
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>Share</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              {(
                [
                  { id: "analytics", label: "Analytics" },
                  { id: "goals", label: "Goals & PRs" },
                  { id: "history", label: "History" }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setYouSubTab(t.id)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer ${
                    youSubTab === t.id
                      ? "bg-[var(--primary)] text-white"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* =================================================================
            SUBVIEW: GUIDED CARDIO INTERVALS BUILDER
           ================================================================= */}
        {(activeSection === "intervals" ||
          (activeSection === "main" && activeTab === "workout" && workoutSubTab === "intervals")) && (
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
        {(activeSection === "programmes" ||
          (activeSection === "main" && activeTab === "workout" && workoutSubTab === "programmes")) && (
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
        {(activeSection === "history" ||
          (activeSection === "main" && activeTab === "you" && youSubTab === "history")) && (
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

            {loadingInitial && filteredHistory.length === 0 ? (
              <div className="space-y-2.5" aria-label="Loading cardio history">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 flex items-center justify-between gap-3 animate-pulse">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 w-32 rounded bg-[var(--surface-2)]" />
                        <div className="h-2.5 w-24 rounded bg-[var(--surface-2)]" />
                      </div>
                    </div>
                    <div className="h-4 w-20 rounded bg-[var(--surface-2)]" />
                  </div>
                ))}
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] text-xs text-neutral-400">
                No matching cardio activities found.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredHistory.slice(0, historyVisibleCount).map((act) => {
                  const cfg = getActivityConfig(act.activityType);
                  const Icon = getActivityIcon(act.activityType);
                  return (
                    <div
                      key={act.id}
                      onClick={() => setDetailActivity(act)}
                      className="p-4 rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 hover:border-[#E10600] flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer afh-card-select-none"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: cfg.accentHex }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black truncate">{act.title}</span>
                            {act.syncState === "pending" ? (
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[9px] font-mono font-bold uppercase shrink-0">
                                Waiting to sync
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[9px] font-mono font-bold uppercase shrink-0">
                                Synced
                              </span>
                            )}
                          </div>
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

                {filteredHistory.length > historyVisibleCount && (
                  <button
                    type="button"
                    onClick={() => setHistoryVisibleCount((prev) => prev + 15)}
                    className="w-full min-h-[44px] rounded-2xl bg-[var(--surface)] dark:bg-[#19191F] border border-[var(--border)] dark:border-white/10 text-xs font-black uppercase cursor-pointer"
                  >
                    Show More ({filteredHistory.length - historyVisibleCount} more loaded)
                  </button>
                )}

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
        {(activeSection === "analytics" ||
          (activeSection === "main" && activeTab === "you" && youSubTab === "analytics")) && (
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
        {(activeSection === "goals" ||
          (activeSection === "main" && activeTab === "you" && youSubTab === "goals")) && (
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
                        <div className="text-sm font-bold text-[var(--fg)]">{item.title}</div>
                        <div className="text-[11px] text-[var(--fg-muted)]">{item.tag}</div>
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#E10600]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                  Location Permission Blocked
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
                State: DENIED
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">{permModal.message}</p>
            <div className="rounded-2xl bg-black/60 border border-[var(--border)] dark:border-white/10 p-4 space-y-3 text-[11px] text-neutral-300">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                  <span className="w-2 h-2 rounded-full bg-[#E10600] shrink-0" />
                  Android Chrome Reset Steps:
                </div>
                <ol className="list-decimal list-inside pl-1 space-y-1 text-neutral-300 leading-relaxed">
                  <li>Tap the <strong>tune / padlock icon (🎛️ or 🔒)</strong> on the left side of the address bar.</li>
                  <li>Tap <strong>Permissions</strong> (or <strong>Site settings</strong>).</li>
                  <li>Under <strong>Location</strong>, select <strong>Allow</strong> and enable <strong>Use precise location</strong>.</li>
                  <li>Tap <strong>&ldquo;Try again&rdquo;</strong> below.</li>
                </ol>
              </div>

              <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                  <span className="w-2 h-2 rounded-full bg-[#E10600] shrink-0" />
                  iPhone Safari Reset Steps:
                </div>
                <ol className="list-decimal list-inside pl-1 space-y-1 text-neutral-300 leading-relaxed">
                  <li>Open iOS <strong>Settings</strong> app.</li>
                  <li>Tap <strong>Privacy &amp; Security</strong> → <strong>Location Services</strong> (ensure toggle is ON).</li>
                  <li>Scroll down to <strong>Safari Websites</strong> → select <strong>While Using the App</strong> and switch <strong>Precise Location</strong> ON.</li>
                  <li><em>(If added to Home Screen)</em>: In iPhone Settings, scroll down to <strong>ALEXFITNESSHUB</strong> → <strong>Location</strong> → <strong>While Using</strong>.</li>
                  <li>Return to Safari and tap <strong>&ldquo;Try again&rdquo;</strong> below.</li>
                </ol>
              </div>

              {isCapacitorNative() && (
                <div className="border-t border-white/10 pt-2.5 space-y-1 text-neutral-300">
                  <strong className="text-white">Installed App:</strong> Phone Settings → Apps → ALEXFITNESSHUB → Permissions → Location → Allow.
                </div>
              )}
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
          initialPermissionGranted={permissionPregranted}
          onFinishSession={(draft) => {
            setPermissionPregranted(false);
            handleFinishLiveSession(draft);
          }}
          onDiscard={() => {
            setLiveTrackerOpen(false);
            setLiveInitialDraft(null);
            setPermissionPregranted(false);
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
    </ModuleShell>
  );
}
