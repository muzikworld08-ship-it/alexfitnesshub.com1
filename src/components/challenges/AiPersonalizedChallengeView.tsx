import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Dumbbell,
  HeartPulse,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { useWorkoutTimer } from "../../context/WorkoutTimerContext";
import { getProgramFallbackArtwork, type ProgramCatalogEntry } from "../../constants/programCatalog";
import { hasPaidAccess, isFreeProgramId, redirectToUpgradePricing } from "../../utils/accessControl";
import { getLocalDateKey, getUserTimeZone } from "../../utils/timezone";
import { recordDailyWorkoutCompletionAsync } from "../../utils/programWaitManager";
import {
  recordMemberDailyRoutine,
  recordMemberExerciseCompletion,
} from "../../services/firestoreScheduleSync";
import {
  getLatestPlanChange,
  recordPlanChangeNotice,
  type PlanChangeNoticeRecord,
} from "../../services/planChangeService";
import { ProgramHeroBanner } from "../ProgramHeroBanner";
import { UnifiedExerciseMedia } from "../UnifiedExerciseMedia";
import { SequentialWorkoutPlayer } from "../SequentialWorkoutPlayer";
import type { SequentialWorkoutExercise } from "../../utils/sequentialWorkoutPlayer";
import type { AiPlanDay, AiWorkoutPlanDoc } from "../../services/aiWorkoutRulesService";
import type { EligibleExerciseRecord } from "../../services/aiExerciseLibraryMatcher";
import {
  computeTotalWeeks,
  deriveUserChallengePreferences,
  type UserChallengePreferences,
} from "../../services/aiChallengePrefUtils";
import {
  applyDrillSubstitutionToWeekPlan,
  computeWeeklyCompletionStats,
  mergeAdaptedWeekPreservingCompletedDays,
} from "../../services/aiChallengeAdaptation";
import {
  completeChallengeDayOnServer,
  fetchChallengeDayAccess,
  fetchChallengeScheduleStatus,
  generateAndPersistAiChallengeWeek,
  loadUserAiChallengeWeeks,
  persistAiChallengeWeekPlan,
  requestAiExerciseSubstitutes,
  requestAiChallengeWeekGeneration,
  saveUserAiChallengeEnrollment,
  type ServerChallengeScheduleStatusResponse,
} from "../../services/aiChallengeService";
import {
  isChallengeDayAccessible,
  type WorkoutDifficultyRating,
} from "../../utils/challengeScheduleLock";
import ProgramCooldownWaitingScreen from "../ProgramCooldownWaitingScreen";
import RestDayCard from "../RestDayCard";
import AiChallengeSetupModal from "./AiChallengeSetupModal";
import {
  PostWorkoutCheckInModal,
  type PostWorkoutPreFillPayload,
} from "../PostWorkoutCheckInModal";
import type { SetLogEntry } from "../../services/workoutFeedbackService";

export interface AiChallengeSessionItem {
  id: string;
  weekNumber: number;
  dayNumber: number;
  title: string;
  focus: string;
  isRecoveryDay: boolean;
  isApproved: boolean;
  status: AiWorkoutPlanDoc["status"];
  drills: AiPlanDay["drills"];
}

export function makeAiChallengeSessionId(
  programId: string,
  weekNumber: number,
  dayNumber: number
): string {
  const safeProg = String(programId || "challenge")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_");
  return `aich_${safeProg}_w${Math.max(1, weekNumber)}_d${Math.max(1, dayNumber)}`;
}

/**
 * Pure converter turning a persisted weekly AI plan block into renderable session items,
 * keeping explicit recovery days visible and preserving verified real GIF URLs.
 */
export function convertAiWeekDaysToSessions(
  weekPlan: AiWorkoutPlanDoc
): AiChallengeSessionItem[] {
  const weekNum = Math.max(1, Math.round(Number(weekPlan.weekNumber) || 1));
  const isApproved = weekPlan.status === "approved" && weekPlan.published === true;
  const days = Array.isArray(weekPlan.days) ? weekPlan.days : [];
  return days
    .slice()
    .sort((a, b) => (Number(a.dayNumber) || 0) - (Number(b.dayNumber) || 0))
    .map((d, idx) => {
      const dayNumber = Math.max(1, Math.round(Number(d.dayNumber) || (weekNum - 1) * 7 + idx + 1));
      const isRecoveryDay = d.isRecoveryDay === true || !Array.isArray(d.drills) || d.drills.length === 0;
      return {
        id: makeAiChallengeSessionId(weekPlan.programId, weekNum, dayNumber),
        weekNumber: weekNum,
        dayNumber,
        title: d.title || (isRecoveryDay ? `Day ${dayNumber}: Recovery Day` : `Day ${dayNumber} Training`),
        focus: d.focus || (isRecoveryDay ? "Active Recovery" : "Full Body"),
        isRecoveryDay,
        isApproved,
        status: weekPlan.status,
        drills: isRecoveryDay ? [] : (d.drills || []),
      };
    });
}

/**
 * Returns the week numbers where every training day is completed.
 * Used to protect completed weeks from accidental regeneration.
 */
export function getCompletedWeekNumbers(
  weeks: AiWorkoutPlanDoc[],
  completedIds: string[]
): number[] {
  const doneSet = new Set(completedIds);
  const completedWeeks: number[] = [];
  for (const w of weeks) {
    const sessions = convertAiWeekDaysToSessions(w).filter((s) => !s.isRecoveryDay && s.drills.length > 0);
    if (sessions.length > 0 && sessions.every((s) => doneSet.has(s.id))) {
      completedWeeks.push(Math.max(1, Math.round(Number(w.weekNumber) || 1)));
    }
  }
  return Array.from(new Set(completedWeeks)).sort((a, b) => a - b);
}

/**
 * Finds the next uncompleted approved training workout across loaded AI weeks.
 */
export function findNextAiChallengeSession(
  weeks: AiWorkoutPlanDoc[],
  completedIds: string[]
): AiChallengeSessionItem | null {
  const doneSet = new Set(completedIds);
  const sortedWeeks = weeks
    .slice()
    .sort((a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1));

  for (const w of sortedWeeks) {
    const sessions = convertAiWeekDaysToSessions(w);
    const next = sessions.find(
      (s) => !s.isRecoveryDay && s.isApproved && s.drills.length > 0 && !doneSet.has(s.id)
    );
    if (next) return next;
  }
  return null;
}

export interface AiPersonalizedChallengeViewProps {
  entry: ProgramCatalogEntry;
  setView: (v: string) => void;
}

export const AiPersonalizedChallengeView: React.FC<AiPersonalizedChallengeViewProps> = ({
  entry,
  setView,
}) => {
  const {
    user,
    programProgress,
    setActiveTrainingProgram,
    markProgramWorkoutComplete,
  } = useApp();
  const { startGuidedWorkout } = useWorkoutTimer();

  const programKey = entry.progressKey || entry.id;
  const totalDays = Math.max(7, Number(entry.totalDays) || 30);
  const totalWeeks = computeTotalWeeks(totalDays);
  const isPaidMember = hasPaidAccess(user);
  const isFreeEntry = isFreeProgramId(entry.id);
  const isLocked = Boolean(!isFreeEntry && entry.isPremium && !isPaidMember);
  const activeTimeZone = getUserTimeZone(user?.timeZone);
  const isAiPaused = entry.aiConfig?.enabled === false;

  const progress = programProgress?.[programKey] || programProgress?.[entry.id];
  const completedIds = progress?.completedWorkoutIds || [];

  const [weeks, setWeeks] = useState<AiWorkoutPlanDoc[]>([]);
  const [loadingWeeks, setLoadingWeeks] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(1);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupTargetWeek, setSetupTargetWeek] = useState<number>(1);
  const [generating, setGenerating] = useState(false);
  const [generationComplete, setGenerationComplete] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const activeSessionStorageKey = useMemo(
    () => `afh_active_ai_session_v1_${user?.uid || "guest"}_${entry.id}`,
    [user?.uid, entry.id]
  );
  const [activeSession, setActiveSessionState] = useState<AiChallengeSessionItem | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(`afh_active_ai_session_v1_${user?.uid || "guest"}_${entry.id}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AiChallengeSessionItem;
      if (parsed && parsed.id && Array.isArray(parsed.drills) && parsed.drills.length > 0) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });
  const setActiveSession = useCallback(
    (next: AiChallengeSessionItem | null) => {
      setActiveSessionState(next);
      if (typeof window === "undefined") return;
      try {
        if (next) {
          window.localStorage.setItem(activeSessionStorageKey, JSON.stringify(next));
        } else {
          window.localStorage.removeItem(activeSessionStorageKey);
        }
      } catch {}
    },
    [activeSessionStorageKey]
  );
  const [postWorkoutCheckIn, setPostWorkoutCheckIn] = useState<{
    session: AiChallengeSessionItem;
    durationSeconds: number;
    difficultyRating?: string;
    setLogsByExercise?: Record<string, SetLogEntry[]>;
    unlockAtMs?: number;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [serverLock, setServerLock] = useState<ServerChallengeScheduleStatusResponse | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [verifyingDayId, setVerifyingDayId] = useState<string | null>(null);
  const [planChangeNotice, setPlanChangeNotice] = useState<PlanChangeNoticeRecord | null>(() =>
    getLatestPlanChange(user?.uid)
  );
  const [swapTarget, setSwapTarget] = useState<{
    session: AiChallengeSessionItem;
    drill: AiPlanDay["drills"][number];
  } | null>(null);
  const [swapCandidates, setSwapCandidates] = useState<EligibleExerciseRecord[]>([]);
  const [loadingSwaps, setLoadingSwaps] = useState(false);
  const [applyingSwapId, setApplyingSwapId] = useState<string | null>(null);
  const [swapError, setSwapError] = useState<string | null>(null);

  const challengeEnv: "home" | "gym" | "both" =
    entry.environment === "home" || entry.environment === "gym"
      ? entry.environment
      : "both";

  const derivedPrefs = useMemo(
    () => deriveUserChallengePreferences(user, challengeEnv, entry.aiConfig),
    [user, challengeEnv, entry.aiConfig]
  );

  const weeksByNumber = useMemo(() => {
    const map = new Map<number, AiWorkoutPlanDoc>();
    for (const w of weeks) {
      map.set(Math.max(1, Math.round(Number(w.weekNumber) || 1)), w);
    }
    return map;
  }, [weeks]);

  const completedWeekNumbers = useMemo(
    () => getCompletedWeekNumbers(weeks, completedIds),
    [weeks, completedIds]
  );

  const progressStats = useMemo(
    () => computeWeeklyCompletionStats(weeks, completedIds, makeAiChallengeSessionId),
    [weeks, completedIds]
  );

  const nextSession = useMemo(
    () => findNextAiChallengeSession(weeks, completedIds),
    [weeks, completedIds]
  );

  const activeWeekPlan = weeksByNumber.get(selectedWeekNum) || null;
  const activeWeekSessions = useMemo(
    () => (activeWeekPlan ? convertAiWeekDaysToSessions(activeWeekPlan) : []),
    [activeWeekPlan]
  );

  const savedPreferences: Partial<UserChallengePreferences> | null = useMemo(() => {
    const latest = weeks[weeks.length - 1];
    if (!latest) return null;
    return {
      level: latest.level,
      location: latest.location,
      equipment: Array.isArray(latest.equipment) ? latest.equipment : [],
      daysPerWeek: Number(latest.daysPerWeek) || derivedPrefs.preferences.daysPerWeek,
      sessionDurationMinutes:
        Number(latest.sessionDurationMinutes) || derivedPrefs.preferences.sessionDurationMinutes,
      goal: latest.goal || derivedPrefs.preferences.goal,
      injuries: Array.isArray(latest.injuries) ? latest.injuries : [],
    };
  }, [weeks, derivedPrefs.preferences]);

  const fetchWeeks = useCallback(async () => {
    if (!user?.uid) {
      setWeeks([]);
      return;
    }
    setLoadingWeeks(true);
    setLoadError(null);
    try {
      const loaded = await loadUserAiChallengeWeeks(user.uid, entry.id);
      setWeeks(loaded);
      if (loaded.length > 0) {
        const nextPending = findNextAiChallengeSession(loaded, completedIds);
        if (nextPending) {
          setSelectedWeekNum(nextPending.weekNumber);
        } else {
          setSelectedWeekNum(Number(loaded[0].weekNumber) || 1);
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || "Could not load your personalized challenge schedule.");
    } finally {
      setLoadingWeeks(false);
    }
  }, [user?.uid, entry.id]);

  const refreshServerLockStatus = useCallback(async () => {
    if (!user?.uid) {
      setServerLock(null);
      return null;
    }
    const status = await fetchChallengeScheduleStatus(entry.id, activeTimeZone);
    if (status.ok) {
      setServerLock(status);
      if (typeof status.serverNowMs === "number" && Number.isFinite(status.serverNowMs)) {
        const offset = status.serverNowMs - Date.now();
        setServerOffsetMs(offset);
        try {
          localStorage.setItem("afh_server_clock_offset_ms", String(offset));
        } catch {}
      }
      return status;
    }
    return null;
  }, [user?.uid, entry.id, activeTimeZone]);

  useEffect(() => {
    void fetchWeeks();
    void refreshServerLockStatus();
  }, [fetchWeeks, refreshServerLockStatus]);

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshServerLockStatus();
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshServerLockStatus]);

  const effectiveLockStatus = useMemo(() => {
    const serverCompleted = serverLock?.completedDays || [];
    const mergedCompleted = Array.from(new Set(serverCompleted));
    const isLocked = Boolean(
      serverLock?.isLocked && (serverLock?.unlockAtMs || 0) > Date.now() + serverOffsetMs
    );
    return {
      completedDays: mergedCompleted,
      currentUnlockedDay: serverLock?.currentUnlockedDay || 1,
      isLocked,
      nextDayNumber: serverLock?.nextDayNumber || 1,
      nextDayIsRestDay: Boolean(serverLock?.nextDayIsRestDay),
      unlockAtMs: serverLock?.unlockAtMs || 0,
      lastCompletedDay: serverLock?.lastCompletedDay || 0,
      nextTrainingDayNumber: serverLock?.nextTrainingDayNumber || (serverLock?.nextDayNumber || 1),
      nextTrainingUnlockAtMs: serverLock?.nextTrainingUnlockAtMs || (serverLock?.unlockAtMs || 0),
    };
  }, [serverLock, serverOffsetMs]);

  const handleOpenSessionSafely = async (session: AiChallengeSessionItem) => {
    if (!user?.uid) {
      setView("login");
      return;
    }
    setVerifyingDayId(session.id);
    setLoadError(null);
    try {
      const check = await fetchChallengeDayAccess(entry.id, session.dayNumber, activeTimeZone);
      if (check.locked) {
        await refreshServerLockStatus();
        setStatusNotice(
          check.message || `Day ${session.dayNumber} is locked until your scheduled unlock time.`
        );
        return;
      }
      if (!check.ok) {
        setLoadError(check.error || "Could not verify workout unlock status. Please try again.");
        return;
      }
      if (check.isRestDay) {
        await refreshServerLockStatus();
        return;
      }
      setActiveSession(session);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setVerifyingDayId(null);
    }
  };

  const openSetupForWeek = (weekNum: number) => {
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      redirectToUpgradePricing(entry.title, setView);
      return;
    }
    setGenError(null);
    setStatusNotice(null);
    setSetupTargetWeek(weekNum);
    setShowSetupModal(true);
  };

  const handleGenerateWeek = async (
    weekNum: number,
    prefs: UserChallengePreferences,
    isInitialJoin: boolean
  ) => {
    if (!user?.uid) {
      setView("login");
      return;
    }
    if (completedWeekNumbers.includes(weekNum)) {
      setGenError(`Week ${weekNum} is already completed and preserved in your history.`);
      return;
    }
    setGenerating(true);
    setGenerationComplete(false);
    setGenError(null);
    setStatusNotice(null);

    try {
      const existingWeek = weeksByNumber.get(weekNum);

      // When adapting an existing uncompleted week, merge while preserving any already-completed days verbatim
      if (existingWeek && !isInitialJoin) {
        const genRes = await requestAiChallengeWeekGeneration({
          programId: entry.id,
          programTitle: entry.title,
          totalDays,
          weekNumber: weekNum,
          completedWeeks: completedWeekNumbers,
          challengeEnvironment: challengeEnv,
          aiConfig: entry.aiConfig,
          preferences: prefs,
        });
        if (!genRes.ok || !genRes.plan) {
          setGenError(genRes.error || "Could not adapt your weekly plan. Your existing schedule was preserved.");
          return;
        }
        const adaptationReason = `Updated to ${prefs.location} · ${prefs.level} · ${prefs.daysPerWeek}d/wk`;
        const merged = mergeAdaptedWeekPreservingCompletedDays({
          existingWeek,
          adaptedWeek: { ...genRes.plan, userId: user.uid, programId: entry.id },
          completedIds,
          updatedBy: user.uid,
          adaptationSummary: adaptationReason,
          sessionIdBuilder: makeAiChallengeSessionId,
        });
        const persistRes = await persistAiChallengeWeekPlan(merged, {
          userName: user.displayName || user.email || undefined,
        });
        if (!persistRes.ok || !persistRes.plan) {
          setGenError(persistRes.error || "Could not save adapted plan. Your previous plan is intact.");
          return;
        }
        const savedPlan = persistRes.plan;
        setWeeks((prev) =>
          [...prev.filter((w) => w.planId !== savedPlan.planId), savedPlan].sort(
            (a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1)
          )
        );
        await saveUserAiChallengeEnrollment({
          userId: user.uid,
          programId: entry.id,
          level: prefs.level,
          totalDays,
          daysPerWeek: prefs.daysPerWeek,
        });
        const notice = await recordPlanChangeNotice({
          userId: user.uid,
          title: `Week ${weekNum} Adapted`,
          whatChanged: adaptationReason,
          why:
            prefs.injuries.length > 0
              ? `Adjusted safely around: ${prefs.injuries.join(", ")}. Completed days were preserved.`
              : "Tailored future days to your updated equipment, location, and schedule while preserving completed history.",
          source: prefs.injuries.length > 0 ? "injury_adjustment" : "coach_ai",
        });
        setPlanChangeNotice(notice);
        setSelectedWeekNum(weekNum);
        setGenerationComplete(true);
        await new Promise((resolve) => setTimeout(resolve, 420));
        setGenerationComplete(false);
        setShowSetupModal(false);
        setStatusNotice(
          `Week ${weekNum} adapted (v${savedPlan.version || 2}) and ready right away. Completed sessions were preserved.`
        );
        return;
      }

      const res = await generateAndPersistAiChallengeWeek({
        userId: user.uid,
        userName: user.displayName || user.email || undefined,
        programId: entry.id,
        programTitle: entry.title,
        totalDays,
        weekNumber: weekNum,
        completedWeeks: completedWeekNumbers,
        challengeEnvironment: challengeEnv,
        aiConfig: entry.aiConfig,
        preferences: prefs,
        updateEnrollment: isInitialJoin,
      });

      if (!res.ok || !res.plan) {
        setGenError(res.error || "Could not generate your weekly plan. Please try again.");
        return;
      }

      const savedPlan = res.plan;
      setWeeks((prev) => {
        const filtered = prev.filter((w) => w.planId !== savedPlan.planId);
        return [...filtered, savedPlan].sort(
          (a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1)
        );
      });
      setSelectedWeekNum(weekNum);
      setGenerationComplete(true);
      await new Promise((resolve) => setTimeout(resolve, 420));
      setGenerationComplete(false);
      setShowSetupModal(false);

      if (isInitialJoin) {
        await setActiveTrainingProgram(programKey, {
          programId: programKey,
          programTitle: entry.title,
          category: entry.category,
          imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
          viewName: "custom-program",
          totalWorkouts: totalDays,
          currentDay: 1,
        });
      }

      setStatusNotice(
        `Week ${weekNum} personalized with verified exercises and ready to train now.`
      );
    } catch (err: any) {
      setGenerationComplete(false);
      setGenError(err?.message || "Unexpected error while building your week plan.");
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenSwapModal = async (
    session: AiChallengeSessionItem,
    drill: AiPlanDay["drills"][number]
  ) => {
    if (!activeWeekPlan) return;
    setSwapTarget({ session, drill });
    setSwapCandidates([]);
    setSwapError(null);
    setLoadingSwaps(true);
    try {
      const res = await requestAiExerciseSubstitutes({
        programId: entry.id,
        exerciseId: drill.exerciseId,
        muscleGroup: drill.muscleGroup,
        currentEquipment: drill.equipment,
        level: activeWeekPlan.level,
        location: activeWeekPlan.location,
        equipment: activeWeekPlan.equipment || [],
        injuries: activeWeekPlan.injuries || [],
        excludeIds: session.drills.map((d) => d.exerciseId),
        challengeEnvironment: challengeEnv,
        aiConfig: entry.aiConfig,
      });
      if (!res.ok) {
        setSwapError(res.error || "Could not load verified replacement exercises.");
      } else {
        setSwapCandidates(res.candidates as EligibleExerciseRecord[]);
      }
    } finally {
      setLoadingSwaps(false);
    }
  };

  const handleApplySwap = async (candidate: EligibleExerciseRecord) => {
    if (!swapTarget || !activeWeekPlan || !user?.uid) return;
    setApplyingSwapId(candidate.id);
    setSwapError(null);
    try {
      const applied = applyDrillSubstitutionToWeekPlan({
        weekPlan: activeWeekPlan,
        dayNumber: swapTarget.session.dayNumber,
        oldExerciseId: swapTarget.drill.exerciseId,
        replacement: candidate,
        updatedBy: user.uid,
      });
      if (!applied.ok || !applied.updatedPlan) {
        setSwapError(applied.error || "Could not apply exercise swap.");
        return;
      }
      const persistRes = await persistAiChallengeWeekPlan(applied.updatedPlan, {
        userName: user.displayName || user.email || undefined,
      });
      if (!persistRes.ok || !persistRes.plan) {
        setSwapError(persistRes.error || "Could not save swapped exercise.");
        return;
      }
      const saved = persistRes.plan;
      setWeeks((prev) =>
        [...prev.filter((w) => w.planId !== saved.planId), saved].sort(
          (a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1)
        )
      );
      const notice = await recordPlanChangeNotice({
        userId: user.uid,
        title: `Exercise Swapped (Day ${swapTarget.session.dayNumber})`,
        whatChanged: `${applied.oldExerciseName || swapTarget.drill.exerciseName} → ${candidate.name}`,
        why: `Matched ${candidate.muscleGroup} using verified ${candidate.equipment} exercise with real GIF demonstration.`,
        source: "exercise_swap",
      });
      setPlanChangeNotice(notice);
      setStatusNotice(`Swapped ${swapTarget.drill.exerciseName} for ${candidate.name} (v${saved.version || 2}).`);
      setSwapTarget(null);
    } finally {
      setApplyingSwapId(null);
    }
  };

  const handleCompleteSession = async (
    session: AiChallengeSessionItem,
    meta?: {
      difficultyRating?: WorkoutDifficultyRating;
      durationSeconds?: number;
      exercisesCompleted?: number;
      setLogsByExercise?: Record<string, SetLogEntry[]>;
    }
  ) => {
    if (!user?.uid) {
      setView("login");
      return;
    }
    if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
      setLoadError("Complete at least one exercise before finishing this workout.");
      return;
    }
    setLoadError(null);
    const scheduleDays = weeks.flatMap((w) =>
      convertAiWeekDaysToSessions(w).map((s) => ({
        dayNumber: s.dayNumber,
        isRecoveryDay: s.isRecoveryDay,
        title: s.title,
        focus: s.focus,
      }))
    );

    const serverRes = await completeChallengeDayOnServer({
      programId: entry.id,
      programTitle: entry.title,
      dayNumber: session.dayNumber,
      workoutTitle: session.title,
      exercisesCompleted: meta?.exercisesCompleted ?? session.drills.length,
      durationSeconds: meta?.durationSeconds ?? (activeWeekPlan?.sessionDurationMinutes || 40) * 60,
      difficultyRating: meta?.difficultyRating,
      timeZone: activeTimeZone,
      scheduleDays,
    });

    if (!serverRes.ok) {
      const msg = serverRes.error || "Could not save workout completion to server. Please retry.";
      setLoadError(msg);
      throw new Error(msg);
    }

    if (typeof serverRes.serverNowMs === "number" && Number.isFinite(serverRes.serverNowMs)) {
      const offset = serverRes.serverNowMs - Date.now();
      setServerOffsetMs(offset);
      try {
        localStorage.setItem("afh_server_clock_offset_ms", String(offset));
      } catch {}
    }
    setServerLock(serverRes);

    const dateKey = getLocalDateKey(Date.now(), activeTimeZone);
    await markProgramWorkoutComplete(
      programKey,
      session.id,
      session.title,
      Math.min(totalDays, session.dayNumber + 1),
      session.weekNumber
    );
    await Promise.allSettled([
      recordDailyWorkoutCompletionAsync({
        programId: programKey,
        completedDay: session.dayNumber,
        userEmail: user.email,
        timeZone: activeTimeZone,
        durationMinutes: Math.max(1, Math.round((meta?.durationSeconds || 2400) / 60)),
      }),
      recordMemberDailyRoutine(user.uid, {
        programId: programKey,
        dateKey,
        dayNumber: session.dayNumber,
        cycleDay: ((session.dayNumber - 1) % 7) + 1,
        activityType: "WORKOUT",
        title: session.title.slice(0, 120),
        completed: true,
        completedExerciseIds: session.drills.map((d) => d.exerciseId),
        durationMinutes: Math.max(
          1,
          Math.round((meta?.durationSeconds || (activeWeekPlan?.sessionDurationMinutes || 40) * 60) / 60)
        ),
        timeZone: activeTimeZone,
        completedAtIso: new Date().toISOString(),
      }),
      ...session.drills.map((drill) =>
        recordMemberExerciseCompletion(user.uid, {
          programId: programKey,
          dateKey,
          dayNumber: session.dayNumber,
          exerciseId: drill.exerciseId,
          exerciseName: drill.exerciseName,
          setsCompleted: drill.sets,
          repsCompleted: drill.reps,
          completedAtIso: new Date().toISOString(),
        })
      ),
    ]);

    if (activeSession?.id === session.id) {
      setActiveSession(null);
    }
    setPostWorkoutCheckIn({
      session,
      durationSeconds:
        meta?.durationSeconds ?? (activeWeekPlan?.sessionDurationMinutes || 40) * 60,
      difficultyRating: meta?.difficultyRating,
      setLogsByExercise: meta?.setLogsByExercise,
      unlockAtMs: serverRes.unlockAtMs,
    });
    setStatusNotice(
      `Workout complete! Your next workout unlocks automatically at 12:00 AM.`
    );
  };

  // Launch existing SequentialWorkoutPlayer for any approved AI training session
  if (activeSession && activeSession.drills.length > 0) {
    const playerExercises: SequentialWorkoutExercise[] = activeSession.drills.map((d, idx) => ({
      id: d.exerciseId || `${activeSession.id}_ex_${idx}`,
      name: d.exerciseName,
      mediaUrl: d.gifUrl || "",
      muscleGroups: d.muscleGroup ? [d.muscleGroup] : undefined,
      sets: `${d.sets} Sets`,
      reps: d.reps || "10-12 reps",
      rest: `${d.restSeconds || 60}s`,
      equipment: d.equipment,
      difficulty: activeWeekPlan?.level || entry.difficulty,
      tip: d.note,
    }));

    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--fg)] px-2 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-6xl mx-auto">
        <SequentialWorkoutPlayer
          workoutKey={`aich-${entry.id}-${activeSession.id}`}
          programId={programKey}
          workoutTitle={activeSession.title}
          subtitle={`Week ${activeSession.weekNumber} · Day ${activeSession.dayNumber} · ${activeSession.focus}`}
          dayNumber={activeSession.dayNumber}
          onBackToChallenge={() => setActiveSession(null)}
          backToChallengeLabel="Back to Challenge"
          phaseLabel="AI Personalized"
          dayLabel={`Day ${activeSession.dayNumber} of ${totalDays}`}
          workoutFocus={activeSession.focus}
          workoutDescription={activeWeekPlan?.summary || ""}
          estimatedDuration={`${activeWeekPlan?.sessionDurationMinutes || 40} min`}
          exercises={playerExercises}
          isWorkoutCompleted={completedIds.includes(activeSession.id)}
          completeWorkoutLabel="Finish Workout"
          onCompleteWorkout={async (meta) => {
            await handleCompleteSession(activeSession, meta);
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onReturnToSummary={() => {
            setActiveSession(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
    );
  }

  const resolvedPct = Math.min(
    100,
    Math.round((completedIds.length / Math.max(1, totalDays)) * 100)
  );

  const handleHeroPrimaryCta = () => {
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      redirectToUpgradePricing(entry.title, setView);
      return;
    }
    if (weeks.length === 0) {
      openSetupForWeek(1);
      return;
    }
    if (effectiveLockStatus.isLocked) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (nextSession) {
      void handleOpenSessionSafely(nextSession);
      return;
    }
    const nextUngeneratedWeek = Array.from({ length: totalWeeks }, (_, i) => i + 1).find(
      (wn) => !weeksByNumber.has(wn)
    );
    if (nextUngeneratedWeek && !isAiPaused) {
      openSetupForWeek(nextUngeneratedWeek);
    }
  };

  return (
    <div className="min-h-screen w-full min-w-0 max-w-4xl overflow-x-clip bg-[var(--background)] text-[var(--fg)] px-3 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-32 mx-auto space-y-4">
      <ProgramHeroBanner
        title={entry.title}
        shortDescription={entry.shortDescription || entry.description}
        heroImageUrl={entry.heroImageUrl || entry.thumbnailUrl || getProgramFallbackArtwork(entry, "hero")}
        fallbackImageUrl={entry.thumbnailUrl || getProgramFallbackArtwork(entry, "hero")}
        duration={entry.duration}
        difficulty={savedPreferences?.level || entry.difficulty}
        isPremium={!isFreeEntry && entry.isPremium}
        enrolled={weeks.length > 0 || Boolean(progress?.enrolled)}
        currentDay={nextSession?.dayNumber || progress?.currentDay || 1}
        progressPercent={resolvedPct}
        onBackToChallenges={() => setView("challenges")}
        onPrimaryCta={handleHeroPrimaryCta}
        primaryCtaLabel={
          weeks.length === 0
            ? "Personalize & Start"
            : nextSession
            ? "Start Today's Workout"
            : !isAiPaused && weeks.length < totalWeeks
            ? "Generate Next Workout"
            : "Today's Workout"
        }
        ctaLoading={generating || loadingWeeks}
        ctaError={loadError}
      />

      {/* AI Personalization Header Strip */}
      <section className="w-full max-w-full min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#E10600]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Personalized Challenge</span>
            </span>
            <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
              · {totalWeeks} Weeks
            </span>
          </div>
          {!isLocked && user && (
            <button
              type="button"
              disabled={generating || isAiPaused}
              onClick={() => openSetupForWeek(weeks.length === 0 ? 1 : selectedWeekNum)}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] inline-flex items-center gap-1.5 hover:border-[#E10600]/60 cursor-pointer disabled:opacity-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E10600]" />
              <span>{weeks.length === 0 ? "Set Preferences" : "Edit Preferences"}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-[var(--fg-muted)] leading-relaxed">{entry.description}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Environment</p>
            <p className="text-xs font-black text-[var(--fg)] capitalize mt-0.5">
              {savedPreferences?.location || derivedPrefs.preferences.location}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Level</p>
            <p className="text-xs font-black text-[var(--fg)] capitalize mt-0.5">
              {savedPreferences?.level || derivedPrefs.preferences.level}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Weekly Pace</p>
            <p className="text-xs font-black text-[var(--fg)] mt-0.5 tabular-nums">
              {savedPreferences?.daysPerWeek || derivedPrefs.preferences.daysPerWeek} days/wk
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Completed</p>
            <p className="text-xs font-black text-[var(--fg)] mt-0.5 tabular-nums">
              {completedIds.length} sessions
            </p>
          </div>
        </div>
      </section>

      {isAiPaused && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>New AI week generation is currently paused by the coach. Any weeks already generated remain available below.</span>
        </div>
      )}

      {planChangeNotice && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-xs space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black uppercase tracking-wider text-[10px] text-[#E10600]">
              Coach Update · {planChangeNotice.title}
            </span>
            <span className="text-[10px] text-[var(--fg-muted)]">
              {new Date(planChangeNotice.createdAt).toLocaleDateString()}
            </span>
          </div>
          <p className="font-semibold text-[var(--fg)]">{planChangeNotice.whatChanged}</p>
          <p className="text-[11px] text-[var(--fg-muted)]">{planChangeNotice.why}</p>
        </div>
      )}

      {/* Daily-workout-only mode: multi-week schedule bars hidden from member view */}

      {statusNotice && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusNotice}</span>
        </div>
      )}

      {loadError && (
        <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs font-semibold text-[#E10600] dark:text-red-300 flex items-center justify-between gap-2">
          <span className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => void fetchWeeks()}
            className="text-[11px] font-bold underline shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLocked && (
        <div className="rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--fg)] font-medium">
              {user
                ? "This is a Premium AI Personalized challenge. Upgrade to generate your tailored weekly workouts."
                : "Sign in or upgrade to Premium to personalize and join this challenge."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setView(user ? "pricing" : "login")}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
          >
            {user ? "Unlock Premium" : "Sign In"}
          </button>
        </div>
      )}

      {/* Next Workout Countdown or Dedicated Rest Day Screen (Server-Enforced) */}
      {!isLocked && effectiveLockStatus.isLocked && (
        effectiveLockStatus.nextDayIsRestDay ? (
          <RestDayCard
            programId={entry.id}
            programName={entry.title}
            dayNumber={effectiveLockStatus.nextDayNumber}
            totalDays={totalDays}
            nextTrainingDayNumber={effectiveLockStatus.nextTrainingDayNumber}
            nextTrainingUnlockAtMs={effectiveLockStatus.nextTrainingUnlockAtMs}
            serverNowOffsetMs={serverOffsetMs}
            onOpenNutrition={() => setView("nutrition")}
          />
        ) : (
          <ProgramCooldownWaitingScreen
            programId={programKey}
            programName={entry.title}
            completedDay={effectiveLockStatus.lastCompletedDay || 1}
            nextDay={effectiveLockStatus.nextDayNumber}
            nextUnlockAt={effectiveLockStatus.unlockAtMs}
            serverNowOffsetMs={serverOffsetMs}
            onUnlocked={() => {
              void refreshServerLockStatus();
            }}
            onOpenNutrition={() => setView("nutrition")}
          />
        )
      )}

      {/* Today's Single Daily Workout Only (Completed / Upcoming / Locked day lists hidden) */}
      {!isLocked && loadingWeeks && weeks.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--fg-muted)] flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-[#E10600]" />
          <span>Loading today&apos;s workout...</span>
        </div>
      ) : !isLocked && !effectiveLockStatus.isLocked && nextSession ? (
        <section className="w-full max-w-full min-w-0 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] p-5 sm:p-6 flex flex-col gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#E10600]">
                Week {nextSession.weekNumber} · Day {nextSession.dayNumber} of {totalDays}
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-[var(--fg)] break-words leading-tight">
                {nextSession.title}
              </h3>
              <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                {nextSession.focus} · {activeWeekPlan?.sessionDurationMinutes || 40} min · {nextSession.drills.length} drills
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isAiPaused && !completedWeekNumbers.includes(nextSession.weekNumber) && (
                <button
                  type="button"
                  onClick={() => openSetupForWeek(nextSession.weekNumber)}
                  className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[#E10600] text-[11px] font-bold text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#E10600]" />
                  <span>Adapt</span>
                </button>
              )}
              <div className="w-11 h-11 rounded-2xl bg-[#E10600]/12 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
                <Dumbbell className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Drill Schedule Preview with direct adaptive Swap per drill */}
          {nextSession.drills.length > 0 && (
            <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] overflow-hidden">
              {nextSession.drills.map((drill, idx) => (
                <div
                  key={`${drill.exerciseId}_${idx}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--fg)] truncate">
                      {idx + 1}. {drill.exerciseName}
                    </p>
                    <p className="text-[11px] text-[var(--fg-muted)] tabular-nums truncate">
                      {drill.sets} sets × {drill.reps} · {drill.restSeconds || 60}s rest
                    </p>
                  </div>
                  {nextSession.isApproved && (
                    <button
                      type="button"
                      onClick={() => void handleOpenSwapModal(nextSession, drill)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] hover:border-[#E10600] text-[11px] font-bold text-[var(--fg)] shrink-0 cursor-pointer"
                    >
                      Swap
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {nextSession.isApproved ? (
            <button
              type="button"
              disabled={verifyingDayId === nextSession.id}
              onClick={() => void handleOpenSessionSafely(nextSession)}
              className="w-full min-h-[54px] px-6 rounded-2xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-sm"
            >
              <Play className="w-5 h-5 fill-current shrink-0" />
              <span>
                {verifyingDayId === nextSession.id ? "Checking Access..." : "Start Today's Workout"}
              </span>
            </button>
          ) : (
            <div className="min-h-[44px] px-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Awaiting coach approval. Your daily workout will unlock automatically.</span>
            </div>
          )}
        </section>
      ) : !isLocked && !effectiveLockStatus.isLocked && !nextSession ? (
        <div className="w-full min-w-0 overflow-hidden rounded-3xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-[#E10600] mx-auto" />
          <h3 className="text-sm sm:text-base font-black uppercase text-[var(--fg)]">
            {weeks.length === 0
              ? "Set Up Your Daily Workout"
              : "Prepare Your Next Training Block"}
          </h3>
          <p className="text-xs text-[var(--fg-muted)] max-w-md mx-auto">
            {weeks.length === 0
              ? "Confirm your training location, equipment, and level to unlock today's guided workout."
              : "Your current daily workouts are complete. Generate your next week when ready."}
          </p>
          {!isAiPaused && weeks.length < totalWeeks && (
            <button
              type="button"
              disabled={generating}
              onClick={() => openSetupForWeek(weeks.length === 0 ? 1 : weeks.length + 1)}
              className="min-h-[46px] px-5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>
                {weeks.length === 0 ? "Personalize & Start" : "Generate Next Workout"}
              </span>
            </button>
          )}
        </div>
      ) : null}

      {postWorkoutCheckIn && user?.uid && (
        <PostWorkoutCheckInModal
          open={Boolean(postWorkoutCheckIn)}
          userId={user.uid}
          userTimeZone={activeTimeZone}
          programId={programKey}
          programTitle={entry.title}
          dayNumber={postWorkoutCheckIn.session.dayNumber}
          workoutTitle={postWorkoutCheckIn.session.title}
          durationSeconds={postWorkoutCheckIn.durationSeconds}
          exercises={postWorkoutCheckIn.session.drills.map((d, idx) => ({
            id: d.exerciseId || `${postWorkoutCheckIn.session.id}_ex_${idx}`,
            name: d.exerciseName,
            targetSets: d.sets || 3,
            targetReps: d.reps || "10-12",
            muscleGroup: d.muscleGroup,
          }))}
          initialSetLogs={postWorkoutCheckIn.setLogsByExercise}
          initialDifficultyRating={postWorkoutCheckIn.difficultyRating}
          unlockAtMs={postWorkoutCheckIn.unlockAtMs}
          onShareToFeed={(payload: PostWorkoutPreFillPayload) => {
            try {
              window.sessionStorage.setItem(
                "afh_open_create_post_from_workout",
                JSON.stringify(payload)
              );
            } catch {}
            setPostWorkoutCheckIn(null);
            setView("community");
          }}
          onOpenNutrition={() => {
            setPostWorkoutCheckIn(null);
            setView("nutrition");
          }}
          onClose={() => setPostWorkoutCheckIn(null)}
        />
      )}

      {swapTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[85dvh] overflow-y-auto bg-[var(--surface)] rounded-t-3xl sm:rounded-3xl border border-[var(--line)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-[#E10600]">
                  Swap Exercise · Day {swapTarget.session.dayNumber}
                </p>
                <h3 className="text-base font-black text-[var(--fg)] mt-0.5">
                  Replace {swapTarget.drill.exerciseName}
                </h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  Verified matches with real GIF demos for your equipment, level, and safety settings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                className="p-2 rounded-xl bg-[var(--surface-2)] text-[var(--fg-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {swapError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-[#E10600]">
                {swapError}
              </div>
            )}

            {loadingSwaps ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
                <RefreshCw className="w-4 h-4 animate-spin text-[#E10600]" />
                <span>Finding verified replacements...</span>
              </div>
            ) : swapCandidates.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--fg-muted)]">
                No additional matching exercises with verified GIFs were found for this filter.
              </div>
            ) : (
              <div className="space-y-2">
                {swapCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]"
                  >
                    <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[var(--surface)] border border-[var(--line)]">
                      <UnifiedExerciseMedia
                        exerciseName={cand.name}
                        mediaUrl={cand.gifUrl}
                        fitContainer
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--fg)] truncate">{cand.name}</p>
                      <p className="text-[11px] text-[var(--fg-muted)] capitalize">
                        {cand.muscleGroup} · {cand.equipment} · {cand.difficulty}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(applyingSwapId)}
                      onClick={() => void handleApplySwap(cand)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-[11px] font-black uppercase tracking-wider shrink-0 cursor-pointer"
                    >
                      {applyingSwapId === cand.id ? "Saving..." : "Use"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showSetupModal && (
        <AiChallengeSetupModal
          program={entry}
          profile={user}
          initialPreferences={savedPreferences}
          submitting={generating}
          generationComplete={generationComplete}
          error={genError}
          submitLabel={
            weeks.length === 0
              ? "Build My Week 1 Plan"
              : `Generate Week ${setupTargetWeek} Plan`
          }
          onClose={() => {
            if (!generating && !generationComplete) setShowSetupModal(false);
          }}
          onSubmit={(prefs) => {
            // Update enrollment prefs if editing an already-joined challenge on a completed week or generate target week
            if (completedWeekNumbers.includes(setupTargetWeek)) {
              void saveUserAiChallengeEnrollment({
                userId: user!.uid,
                programId: entry.id,
                level: prefs.level,
                totalDays,
                daysPerWeek: prefs.daysPerWeek,
              }).then(() => {
                setShowSetupModal(false);
                setStatusNotice("Preferences saved for upcoming weeks. Completed weeks remain unchanged.");
              });
              return;
            }
            return handleGenerateWeek(setupTargetWeek, prefs, weeks.length === 0);
          }}
        />
      )}
    </div>
  );
};

export default AiPersonalizedChallengeView;
