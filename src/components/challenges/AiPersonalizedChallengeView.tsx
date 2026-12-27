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
import type { ProgramCatalogEntry } from "../../constants/programCatalog";
import { hasPaidAccess, isFreeProgramId, redirectToUpgradePricing } from "../../utils/accessControl";
import { getUserTimeZone } from "../../utils/timezone";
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
  const [activeSession, setActiveSession] = useState<AiChallengeSessionItem | null>(null);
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
          savedPlan.status === "awaiting_review"
            ? `Week ${weekNum} adapted (v${savedPlan.version || 2}) and routed for coach review.`
            : `Week ${weekNum} adapted (v${savedPlan.version || 2}). Completed sessions were preserved.`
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
        savedPlan.status === "awaiting_review"
          ? `Week ${weekNum} saved and sent for coach review because injury/review rules apply.`
          : `Week ${weekNum} personalized with verified exercises and real GIF demos.`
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
    }
  ) => {
    if (!user?.uid) {
      setView("login");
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

    const dateKey = new Date().toISOString().slice(0, 10);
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
    setStatusNotice(
      meta?.difficultyRating
        ? `Day ${session.dayNumber} saved! Feedback ("${meta.difficultyRating}") recorded.`
        : `Day ${session.dayNumber} completed and saved.`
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
        heroImageUrl={entry.heroImageUrl || entry.thumbnailUrl}
        fallbackImageUrl={entry.thumbnailUrl || ""}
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
            ? "Personalize & Join"
            : nextSession
            ? `Start Workout · Day ${nextSession.dayNumber}`
            : !isAiPaused && weeks.length < totalWeeks
            ? `Generate Week ${weeks.length + 1}`
            : "View Schedule"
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

      {progressStats.totalTrainingDays > 0 && !isLocked && (
        <section className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--fg)] flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#E10600]" />
              <span>Progress Tracker</span>
            </span>
            <span className="text-xs font-black text-[var(--fg)] tabular-nums">
              {progressStats.completedTrainingDays}/{progressStats.totalTrainingDays} · {progressStats.overallPercent}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full bg-[#E10600] rounded-full transition-all duration-300"
              style={{ width: `${Math.max(2, progressStats.overallPercent)}%` }}
            />
          </div>
          <div className="w-full max-w-full flex items-end gap-2 pt-1 overflow-x-auto">
            {progressStats.perWeek.map((wk) => (
              <button
                key={wk.weekNumber}
                type="button"
                onClick={() => setSelectedWeekNum(wk.weekNumber)}
                className="flex flex-col items-center gap-1 min-w-[44px] cursor-pointer"
              >
                <div className="w-7 h-10 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] flex items-end overflow-hidden">
                  <div
                    className={`w-full transition-all ${wk.isComplete ? "bg-emerald-500" : "bg-[#E10600]"}`}
                    style={{ height: `${Math.max(8, wk.completionPercent)}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold text-[var(--fg-muted)] tabular-nums">
                  W{wk.weekNumber}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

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

      {/* Next Workout Spotlight (only when unlocked by server) */}
      {nextSession && !isLocked && !effectiveLockStatus.isLocked && (
        <section className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-[#E10600]/35 bg-[#E10600]/5 p-4 flex flex-col gap-3.5">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-[#E10600]">
              Up Next · Week {nextSession.weekNumber} · Day {nextSession.dayNumber}
            </p>
            <h3 className="text-base sm:text-lg font-black text-[var(--fg)] break-words leading-snug">
              {nextSession.title}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {nextSession.focus && (
                <span className="px-2.5 py-1 rounded-lg bg-[#E10600]/12 border border-[#E10600]/30 text-[11px] font-black text-[#E10600] capitalize">
                  {nextSession.focus}
                </span>
              )}
              {Array.from(
                new Set(
                  nextSession.drills
                    .map((d) => String(d.muscleGroup || "").trim())
                    .filter(Boolean)
                )
              )
                .slice(0, 3)
                .map((mg) => (
                  <span
                    key={mg}
                    className="px-2 py-0.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[10px] font-bold text-[var(--fg)] capitalize"
                  >
                    {mg}
                  </span>
                ))}
              <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
                · {nextSession.drills.length} verified exercises
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={verifyingDayId === nextSession.id}
            onClick={() => void handleOpenSessionSafely(nextSession)}
            className="w-full min-h-[54px] px-6 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-sm"
          >
            <Play className="w-5 h-5 fill-current shrink-0" />
            <span>{verifyingDayId === nextSession.id ? "Checking Access..." : "Start Workout"}</span>
          </button>
        </section>
      )}

      {/* Week Switcher */}
      {!isLocked && (
        <section className="w-full max-w-full min-w-0 overflow-hidden space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
              Weekly Schedule
            </h2>
            <span className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
              {weeks.length} / {totalWeeks} weeks generated
            </span>
          </div>
          <div className="w-full max-w-full flex items-center gap-2 overflow-x-auto pb-1">
            {Array.from({ length: totalWeeks }, (_, idx) => {
              const wk = idx + 1;
              const isSelected = selectedWeekNum === wk;
              const isDone = completedWeekNumbers.includes(wk);
              const isGenerated = weeksByNumber.has(wk);
              return (
                <button
                  key={wk}
                  type="button"
                  onClick={() => setSelectedWeekNum(wk)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition ${
                    isSelected
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : isDone
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                      : isGenerated
                      ? "bg-[var(--surface)] text-[var(--fg)] border-[var(--line)]"
                      : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-dashed border-[var(--line)]"
                  }`}
                >
                  <span>Wk {wk}</span>
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Week Content */}
      {!isLocked && loadingWeeks && weeks.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--fg-muted)] flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-[#E10600]" />
          <span>Loading your personalized challenge...</span>
        </div>
      ) : !isLocked && !activeWeekPlan ? (
        <div className="w-full min-w-0 overflow-hidden rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-[#E10600] mx-auto" />
          <h3 className="text-sm sm:text-base font-black uppercase text-[var(--fg)]">
            {weeks.length === 0
              ? "Build Your Personalized Week 1 Plan"
              : `Week ${selectedWeekNum} Is Ready to Generate`}
          </h3>
          <p className="text-xs text-[var(--fg-muted)] max-w-md mx-auto">
            {weeks.length === 0
              ? "Confirm your training location, equipment, level, and schedule. AI builds your weekly plan strictly from real exercises with verified GIF demos."
              : `Generate Week ${selectedWeekNum} when you are ready. Previous completed weeks are safely preserved and never regenerated.`}
          </p>
          {!isAiPaused && (
            <button
              type="button"
              disabled={generating}
              onClick={() => openSetupForWeek(selectedWeekNum)}
              className="min-h-[44px] px-5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>
                {weeks.length === 0 ? "Personalize & Join" : `Generate Week ${selectedWeekNum}`}
              </span>
            </button>
          )}
        </div>
      ) : (
        !isLocked &&
        activeWeekPlan && (
          <section className="space-y-3">
            {/* Week Overview + Review Status */}
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-[var(--fg)]">{activeWeekPlan.title}</h3>
                <span className="text-[11px] font-bold text-[var(--fg-muted)] tabular-nums">
                  v{activeWeekPlan.version || 1}
                </span>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">{activeWeekPlan.summary}</p>

              {activeWeekPlan.status === "awaiting_review" && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Awaiting Coach Review:</strong> Your plan is saved safely and will unlock for guided training once a coach approves it. Recovery days remain visible below.
                  </span>
                </div>
              )}

              {activeWeekPlan.status === "rejected" && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-[#E10600] dark:text-red-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>Revision Requested:</strong>{" "}
                      {activeWeekPlan.reviewNote || "Your coach asked for adjustments before publishing."}
                    </span>
                  </div>
                  {!isAiPaused && !completedWeekNumbers.includes(selectedWeekNum) && (
                    <button
                      type="button"
                      onClick={() => openSetupForWeek(selectedWeekNum)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#E10600] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Adjust Preferences & Regenerate
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Days List */}
            <div className="space-y-2.5">
              {activeWeekSessions.map((session) => {
                const isDone =
                  completedIds.includes(session.id) ||
                  effectiveLockStatus.completedDays.includes(session.dayNumber);
                const isDayUnlocked =
                  isDone ||
                  isChallengeDayAccessible(session.dayNumber, effectiveLockStatus) ||
                  (!effectiveLockStatus.isLocked && session.dayNumber <= (nextSession?.dayNumber || 1));

                if (session.isRecoveryDay) {
                  return (
                    <RestDayCard
                      key={session.id}
                      programId={entry.id}
                      programName={entry.title}
                      dayNumber={session.dayNumber}
                      totalDays={totalDays}
                      restNotes={session.focus}
                      nextTrainingDayNumber={
                        effectiveLockStatus.nextDayIsRestDay
                          ? effectiveLockStatus.nextTrainingDayNumber
                          : undefined
                      }
                      nextTrainingUnlockAtMs={
                        effectiveLockStatus.nextDayIsRestDay
                          ? effectiveLockStatus.nextTrainingUnlockAtMs
                          : undefined
                      }
                      serverNowOffsetMs={serverOffsetMs}
                    />
                  );
                }

                // Server-enforced locked future workout day: NEVER display exercises before unlock time
                if (!isDayUnlocked) {
                  return (
                    <div
                      key={session.id}
                      data-testid={`locked-day-${session.dayNumber}`}
                      className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]/70 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-black/80 text-[#E10600] flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
                            Day {session.dayNumber} · Locked
                          </p>
                          <h4 className="text-sm font-black text-[var(--fg)] truncate">
                            {session.focus || "Upcoming Workout"}
                          </h4>
                          <p className="text-[11px] text-[var(--fg-muted)]">
                            {effectiveLockStatus.isLocked && session.dayNumber === effectiveLockStatus.nextDayNumber
                              ? "Complete your rest countdown to unlock this session."
                              : "Complete previous training days to unlock."}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)] shrink-0">
                        Locked
                      </span>
                    </div>
                  );
                }

                return (
                  <div
                    key={session.id}
                    className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 shadow-xs"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-black uppercase tracking-wider text-[#E10600]">
                            Day {session.dayNumber}
                          </span>
                          {session.focus && (
                            <span className="px-2 py-0.5 rounded-md bg-[#E10600]/10 border border-[#E10600]/30 text-[10px] font-black uppercase tracking-wider text-[#E10600]">
                              {session.focus}
                            </span>
                          )}
                          {isDone && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Completed
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm sm:text-base font-black text-[var(--fg)] break-words leading-snug">
                          {session.title}
                        </h4>
                        <div className="flex flex-wrap gap-1">
                          {Array.from(
                            new Set(
                              session.drills
                                .map((d) => String(d.muscleGroup || "").trim())
                                .filter(Boolean)
                            )
                          )
                            .slice(0, 4)
                            .map((mg) => (
                              <span
                                key={mg}
                                className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[10px] font-bold text-[var(--fg-muted)] capitalize"
                              >
                                {mg}
                              </span>
                            ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {session.isApproved ? (
                          <>
                            <button
                              type="button"
                              disabled={verifyingDayId === session.id}
                              onClick={() => void handleOpenSessionSafely(session)}
                              className="flex-1 sm:flex-none min-h-[48px] px-5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs sm:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                            >
                              <Play className="w-4 h-4 fill-current shrink-0" />
                              <span>
                                {verifyingDayId === session.id
                                  ? "Checking..."
                                  : isDone
                                  ? "Replay Workout"
                                  : "Start Workout"}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                startGuidedWorkout({
                                  title: session.title,
                                  category: entry.category || "ai_challenge",
                                  programId: programKey,
                                  dayNumber: session.dayNumber,
                                  exercises: session.drills.map((d) => ({
                                    id: d.exerciseId,
                                    name: d.exerciseName,
                                    sets: d.sets,
                                    reps: d.reps,
                                    restSeconds: d.restSeconds,
                                    gifUrl: d.gifUrl,
                                    mediaUrl: d.gifUrl,
                                  })),
                                })
                              }
                              className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5 text-[#E10600]" />
                              <span>Timer</span>
                            </button>
                          </>
                        ) : (
                          <span className="min-h-[36px] px-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Pending Coach Approval</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Verified Exercises with Real GIF Demonstrations (shown ONLY for unlocked/completed days) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--line)]">
                      {session.drills.map((d, dIdx) => (
                        <div
                          key={`${session.id}_${d.exerciseId}_${dIdx}`}
                          className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-[var(--surface)] border border-[var(--line)]">
                            {d.gifUrl ? (
                              <UnifiedExerciseMedia
                                exerciseName={d.exerciseName}
                                mediaUrl={d.gifUrl}
                                fitContainer
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[var(--fg-muted)]">
                                <Dumbbell className="w-4 h-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[var(--fg)] truncate">
                              {d.exerciseName}
                            </p>
                            <p className="text-[11px] text-[var(--fg-muted)] tabular-nums">
                              {d.sets} sets · {d.reps} · {d.restSeconds}s rest
                            </p>
                            {d.note && (
                              <p className="text-[10px] text-[var(--fg-muted)] truncate mt-0.5">
                                {d.note}
                              </p>
                            )}
                          </div>
                          {session.isApproved && !isDone && (
                            <button
                              type="button"
                              onClick={() => void handleOpenSwapModal(session, d)}
                              title={`Swap ${d.exerciseName}`}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] hover:border-[#E10600]/60 text-[10px] font-bold text-[var(--fg)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3 h-3 text-[#E10600]" />
                              <span>Swap</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )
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
