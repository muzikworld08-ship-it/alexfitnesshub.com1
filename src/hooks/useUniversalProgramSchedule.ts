import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { fetchWithFirebaseAuth, getVerifiedFirebaseUid, subscribeAuthUid } from "../lib/firebase";
import {
  ActivityType,
  CompletedExerciseDoc,
  MemberDailyRoutineDoc,
  MemberEnrollmentDoc,
  MemberWeeklyDayConfig,
  MemberWeeklyScheduleDoc,
  ProgramScheduleSlotDoc,
  WeekdayKey,
  recordMemberDailyRoutine,
  recordMemberExerciseCompletion,
  saveMemberEnrollment,
  saveMemberWeeklySchedule,
  subscribeMemberCompletedExercises,
  subscribeMemberSchedule,
  subscribeProgramSchedules,
  type SubscribedMemberScheduleState
} from "../services/firestoreScheduleSync";
import {
  CORE_PROGRAM_CATALOG,
  getBrowserTimeZone,
  normalizeCoreProgramId,
  resolveDailySchedule,
  toLocalDateKey,
  type ResolvedDailySchedule
} from "../services/universalSchedulingEngine";
import { resolveAthleteTier } from "../utils/athleteContext";
import { getDeletedExerciseIds, subscribeDeletedExerciseIds } from "../utils/deletedExercisesStore";
import { getScheduleOverrides, subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveUserTimeZone, subscribeLocalMidnightRollover } from "../utils/timezone";
import { subscribeProgramLevelDays, makeLevelDrillCompletionKey } from "../services/challengeLevelStorage";

export interface UseUniversalProgramScheduleOptions {
  programId: string;
  dayNumber?: number;
  targetDate?: Date | string;
  track?: string;
  tier?: "beginner" | "intermediate" | "advanced";
  allowFallbackDynamicExercises?: boolean;
}

export interface SaveWeeklyPreferencesInput {
  selectedTrainingDays: WeekdayKey[];
  trainingDaysPerWeek?: number;
  weekdayOverrides?: Partial<Record<WeekdayKey, MemberWeeklyDayConfig>>;
  dateOverrides?: Record<string, MemberWeeklyDayConfig>;
  startDateKey?: string;
  timeZone?: string;
}

function getTierKey(rawTier: string): "beginner" | "intermediate" | "advanced" {
  const lower = String(rawTier || "").toLowerCase();
  if (lower.includes("adv")) return "advanced";
  if (lower.includes("inter")) return "intermediate";
  return "beginner";
}

export function useUniversalProgramSchedule(options: UseUniversalProgramScheduleOptions) {
  const { user, exercises } = useApp();
  const canonicalId = normalizeCoreProgramId(options.programId);
  const firestoreProgramKey = canonicalId === "home_180_women" ? "home_180" : canonicalId;

  const catalogEntry = useMemo(
    () => CORE_PROGRAM_CATALOG.find((p) => p.id === firestoreProgramKey) || CORE_PROGRAM_CATALOG[0],
    [firestoreProgramKey]
  );

  const [scheduleOverrides, setScheduleOverrides] = useState<Record<string, any>>(() => getScheduleOverrides());
  const [deletedExerciseIds, setDeletedExerciseIds] = useState<string[]>(() => getDeletedExerciseIds());
  const [programSlots, setProgramSlots] = useState<Record<string, ProgramScheduleSlotDoc>>({});
  const [memberState, setMemberState] = useState<SubscribedMemberScheduleState>({
    enrollment: null,
    weeklySchedule: null,
    dailyRoutines: {}
  });
  const [completedExercisesList, setCompletedExercisesList] = useState<CompletedExerciseDoc[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState<boolean>(false);
  const [savingPreferences, setSavingPreferences] = useState<boolean>(false);
  const [verifiedAuthUid, setVerifiedAuthUid] = useState<string | null>(() => getVerifiedFirebaseUid());
  const [levelStorageTick, setLevelStorageTick] = useState<number>(0);
  const [dateRefreshTick, setDateRefreshTick] = useState<number>(0);

  useEffect(() => {
    return subscribeAuthUid((uid) => {
      setVerifiedAuthUid(uid);
    });
  }, []);

  // Refresh schedule automatically when reopening app, changing timezone, or crossing local midnight
  useEffect(() => {
    return subscribeLocalMidnightRollover(
      () => user?.timeZone,
      () => {
        setDateRefreshTick((n) => n + 1);
      }
    );
  }, [user?.timeZone]);

  useEffect(() => {
    const unsub = subscribeScheduleOverrides((next) => {
      setScheduleOverrides(next);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = subscribeDeletedExerciseIds((ids) => {
      setDeletedExerciseIds(ids);
    });
    return () => unsub();
  }, []);

  // Real-time subscription to `programs/{programId}/schedules`
  useEffect(() => {
    if (!firestoreProgramKey) return;
    const unsub = subscribeProgramSchedules(
      firestoreProgramKey,
      (slots) => {
        setProgramSlots(slots);
      },
      (err) => {
        console.warn("[useUniversalProgramSchedule] Program slot listener warning:", err.message);
      }
    );
    return () => unsub();
  }, [firestoreProgramKey]);

  // Real-time subscriptions to member enrollment, weekly schedule, daily routines, and completed exercises
  useEffect(() => {
    const uid = verifiedAuthUid && user?.uid && verifiedAuthUid === user.uid.trim() ? verifiedAuthUid : null;
    if (!uid || !firestoreProgramKey) {
      setMemberState({ enrollment: null, weeklySchedule: null, dailyRoutines: {} });
      setCompletedExercisesList([]);
      return;
    }

    let isMounted = true;
    setScheduleLoading(true);

    const unsubSchedule = subscribeMemberSchedule(
      uid,
      firestoreProgramKey,
      (state) => {
        if (!isMounted) return;
        setMemberState(state);
        setScheduleLoading(false);
      },
      (err) => {
        console.warn("[useUniversalProgramSchedule] Member schedule listener warning:", err.message);
        if (isMounted) setScheduleLoading(false);
      }
    );

    const unsubCompleted = subscribeMemberCompletedExercises(
      uid,
      firestoreProgramKey,
      (records) => {
        if (!isMounted) return;
        setCompletedExercisesList(records);
      },
      (err) => {
        console.warn("[useUniversalProgramSchedule] Completed exercises listener warning:", err.message);
      }
    );

    // One-time backend API fallback read if Firestore snapshot is empty/offline
    (async () => {
      try {
        const res = await fetchWithFirebaseAuth(
          `/api/member/schedule?programId=${encodeURIComponent(firestoreProgramKey)}`
        );
        if (res.ok && isMounted) {
          const data = await res.json().catch(() => ({}));
          if (data?.success && (data.enrollment || data.weeklySchedule)) {
            setMemberState((prev) => ({
              enrollment: prev.enrollment || (data.enrollment as MemberEnrollmentDoc | null) || null,
              weeklySchedule: prev.weeklySchedule || (data.weeklySchedule as MemberWeeklyScheduleDoc | null) || null,
              dailyRoutines: prev.dailyRoutines
            }));
          }
        }
      } catch {
        // Offline or unauthenticated; real-time listener / local cache still applies
      } finally {
        if (isMounted) setScheduleLoading(false);
      }
    })();

    return () => {
      isMounted = false;
      unsubSchedule();
      unsubCompleted();
    };
  }, [verifiedAuthUid, user?.uid, firestoreProgramKey]);

  const effectiveTier = useMemo(() => {
    if (options.tier) return options.tier;
    return getTierKey(resolveAthleteTier(user));
  }, [options.tier, user]);

  // Real-time subscription strictly to the user's current level in challenge_programs/{programId}/levels/{levelId}
  useEffect(() => {
    if (!firestoreProgramKey || !verifiedAuthUid) return;
    const unsub = subscribeProgramLevelDays(firestoreProgramKey, effectiveTier, () => {
      setLevelStorageTick((n) => n + 1);
    });
    return () => unsub();
  }, [firestoreProgramKey, effectiveTier, verifiedAuthUid]);

  const effectiveTrack = useMemo(() => {
    if (options.track) return options.track;
    if (canonicalId === "home_180_women" || canonicalId === "women_confidence") return "women";
    if (user?.gender?.toLowerCase() === "female") return "women";
    return undefined;
  }, [options.track, canonicalId, user?.gender]);

  const effectiveTimeZone = useMemo(
    () => resolveUserTimeZone(user?.timeZone),
    [user?.timeZone]
  );

  const currentDateKey = useMemo(
    () => toLocalDateKey(new Date(), effectiveTimeZone),
    [effectiveTimeZone, dateRefreshTick]
  );

  const hasConfiguredSchedule = Boolean(
    (memberState.enrollment?.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(memberState.enrollment.startDateKey)) ||
      (Array.isArray(memberState.weeklySchedule?.selectedTrainingDays) &&
        memberState.weeklySchedule!.selectedTrainingDays.length > 0)
  );

  // Never shift today forward into the future when enrollment.startDateKey is missing!
  // Only compute a date offset from a real stored enrollment.startDateKey.
  const resolvedTargetDate = useMemo(() => {
    if (options.targetDate) return options.targetDate;
    if (
      typeof options.dayNumber === "number" &&
      Number.isFinite(options.dayNumber) &&
      options.dayNumber >= 1 &&
      memberState.enrollment?.startDateKey &&
      /^\d{4}-\d{2}-\d{2}$/.test(memberState.enrollment.startDateKey)
    ) {
      const targetDay = Math.floor(options.dayNumber);
      const [y, m, d] = memberState.enrollment.startDateKey.split("-").map(Number);
      const shifted = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + (targetDay - 1), 12, 0, 0));
      return toLocalDateKey(shifted, "UTC");
    }
    return currentDateKey;
  }, [options.targetDate, options.dayNumber, memberState.enrollment?.startDateKey, currentDateKey]);

  const resolvedSchedule: ResolvedDailySchedule = useMemo(() => {
    return resolveDailySchedule({
      programId: canonicalId === "home_180_women" ? "home_180" : canonicalId,
      dayNumber: options.dayNumber,
      targetDate: resolvedTargetDate,
      timeZone: effectiveTimeZone,
      track: effectiveTrack,
      tier: effectiveTier,
      allExercises: exercises,
      scheduleOverrides,
      programSlots,
      memberWeeklySchedule: memberState.weeklySchedule,
      enrollment: memberState.enrollment,
      deletedExerciseIds,
      allowFallbackDynamicExercises: options.allowFallbackDynamicExercises
    });
  }, [
    canonicalId,
    options.dayNumber,
    resolvedTargetDate,
    effectiveTimeZone,
    effectiveTrack,
    effectiveTier,
    exercises,
    scheduleOverrides,
    programSlots,
    memberState.weeklySchedule,
    memberState.enrollment,
    deletedExerciseIds,
    options.allowFallbackDynamicExercises,
    levelStorageTick,
    dateRefreshTick
  ]);

  const todayRoutineDoc: MemberDailyRoutineDoc | null = useMemo(() => {
    const byDate = memberState.dailyRoutines[resolvedSchedule.dateKey] || null;
    if (typeof options.dayNumber === "number" && Number.isFinite(options.dayNumber)) {
      if (byDate && (typeof byDate.dayNumber !== "number" || byDate.dayNumber === options.dayNumber)) {
        return byDate;
      }
      const matchByDay = Object.values(memberState.dailyRoutines).find(
        (doc) => doc && doc.dayNumber === options.dayNumber
      );
      return matchByDay || null;
    }
    return byDate;
  }, [memberState.dailyRoutines, resolvedSchedule.dateKey, options.dayNumber]);

  const isDayCompleted = Boolean(
    todayRoutineDoc?.completed &&
      (typeof options.dayNumber !== "number" ||
        typeof todayRoutineDoc.dayNumber !== "number" ||
        todayRoutineDoc.dayNumber === options.dayNumber)
  );

  const completedExerciseIdSet = useMemo(() => {
    const ids = new Set<string>();
    for (const rec of completedExercisesList) {
      if (rec.dateKey !== resolvedSchedule.dateKey) continue;
      // Separate progress per level: ignore completions explicitly belonging to a different level
      if (rec.levelId && rec.levelId !== effectiveTier) continue;
      if (rec.entryId) ids.add(String(rec.entryId));
      if (rec.exerciseId) ids.add(String(rec.exerciseId));
    }
    if (Array.isArray(todayRoutineDoc?.completedExerciseIds)) {
      for (const id of todayRoutineDoc.completedExerciseIds) {
        ids.add(String(id));
      }
    }
    return ids;
  }, [completedExercisesList, resolvedSchedule.dateKey, todayRoutineDoc, effectiveTier]);

  const saveWeeklySchedulePreferences = useCallback(
    async (input: SaveWeeklyPreferencesInput): Promise<{ ok: boolean; error?: string }> => {
      const authUid = getVerifiedFirebaseUid(user?.uid);
      if (!authUid) {
        return { ok: false, error: "Please sign in to save your personalized weekly schedule." };
      }

      setSavingPreferences(true);
      try {
        const tz = input.timeZone || effectiveTimeZone || getBrowserTimeZone();
        const startDateKey =
          input.startDateKey ||
          memberState.enrollment?.startDateKey ||
          toLocalDateKey(new Date(), tz);

        const weeklyPayload: Omit<MemberWeeklyScheduleDoc, "userId" | "updatedAt"> = {
          programId: firestoreProgramKey,
          trainingDaysPerWeek:
            input.trainingDaysPerWeek || Math.max(1, input.selectedTrainingDays.length),
          selectedTrainingDays: input.selectedTrainingDays,
          weekdayOverrides: input.weekdayOverrides || memberState.weeklySchedule?.weekdayOverrides || {},
          dateOverrides: input.dateOverrides || memberState.weeklySchedule?.dateOverrides || {},
          timeZone: tz,
          updatedBy: user.email || user.uid
        };

        const enrollmentPayload: Omit<MemberEnrollmentDoc, "userId" | "updatedAt"> = {
          programId: firestoreProgramKey,
          startDateKey,
          timeZone: tz,
          track: effectiveTrack || effectiveTier,
          status: memberState.enrollment?.status || "active",
          totalDays: catalogEntry.totalDays
        };

        // Optimistically update local member state while Firestore write commits
        setMemberState((prev) => ({
          ...prev,
          weeklySchedule: { userId: authUid, ...weeklyPayload },
          enrollment: { userId: authUid, ...enrollmentPayload }
        }));

        const [weeklyRes, enrRes] = await Promise.all([
          saveMemberWeeklySchedule(authUid, weeklyPayload),
          saveMemberEnrollment(authUid, enrollmentPayload)
        ]);

        // Mirror via authenticated server route as redundancy
        fetchWithFirebaseAuth("/api/member/schedule", {
          method: "POST",
          body: JSON.stringify({
            programId: firestoreProgramKey,
            weeklySchedule: weeklyPayload,
            enrollment: enrollmentPayload
          })
        }).catch(() => {});

        if (!weeklyRes.ok && !weeklyRes.pendingSync) {
          return { ok: false, error: weeklyRes.error || enrRes.error || "Failed saving schedule." };
        }
        return { ok: true };
      } catch (err: any) {
        return { ok: false, error: err?.message || "Could not update schedule." };
      } finally {
        setSavingPreferences(false);
      }
    },
    [
      user?.uid,
      user?.email,
      firestoreProgramKey,
      memberState.enrollment,
      memberState.weeklySchedule,
      effectiveTrack,
      effectiveTier,
      catalogEntry.totalDays
    ]
  );

  // Explicit user completion action — NEVER invoke on mount
  const recordCompletedDay = useCallback(
    async (opts?: {
      caloriesBurned?: number;
      durationMinutes?: number;
      completedExerciseIds?: string[];
      dayNumber?: number;
      title?: string;
      activityType?: ActivityType;
    }) => {
      const authUid = getVerifiedFirebaseUid(user?.uid);
      if (!authUid) return { ok: false, pendingSync: false, error: "Not authenticated" };
      const targetDayNum = opts?.dayNumber || resolvedSchedule.dayNumber;
      return recordMemberDailyRoutine(authUid, {
        programId: firestoreProgramKey,
        dateKey: resolvedSchedule.dateKey,
        dayNumber: targetDayNum,
        cycleDay: resolvedSchedule.cycleDay,
        activityType: opts?.activityType ?? resolvedSchedule.activityType,
        title: opts?.title ?? resolvedSchedule.title,
        completed: true,
        completedAtIso: new Date().toISOString(),
        caloriesBurned: opts?.caloriesBurned ?? 320,
        durationMinutes: opts?.durationMinutes ?? 45,
        completedExerciseIds: opts?.completedExerciseIds || Array.from(completedExerciseIdSet),
        timeZone: effectiveTimeZone
      });
    },
    [user?.uid, firestoreProgramKey, resolvedSchedule, completedExerciseIdSet, effectiveTimeZone]
  );

  // Explicit per-exercise completion action — scoped by {programId}_{levelId}_{day}_{entryId}
  const recordCompletedExercise = useCallback(
    async (ex: {
      id: string;
      entryId?: string;
      name: string;
      setsCompleted?: number;
      repsCompleted?: string;
      durationSeconds?: number;
      dayNumber?: number;
    }) => {
      const authUid = getVerifiedFirebaseUid(user?.uid);
      if (!authUid || !ex?.id) return { ok: false, pendingSync: false, error: "Not authenticated" };
      const targetDay = ex.dayNumber || resolvedSchedule.dayNumber;
      const resolvedEntryId = ex.entryId || ex.id;
      const completionKey = makeLevelDrillCompletionKey(firestoreProgramKey, effectiveTier, targetDay, resolvedEntryId);
      return recordMemberExerciseCompletion(authUid, {
        programId: firestoreProgramKey,
        levelId: effectiveTier,
        entryId: resolvedEntryId,
        dateKey: resolvedSchedule.dateKey,
        dayNumber: targetDay,
        exerciseId: ex.id,
        exerciseName: ex.name,
        setsCompleted: ex.setsCompleted,
        repsCompleted: ex.repsCompleted,
        durationSeconds: ex.durationSeconds,
        completedAtIso: new Date().toISOString()
      }).then((res) => ({ ...res, completionKey }));
    },
    [user?.uid, firestoreProgramKey, effectiveTier, resolvedSchedule.dateKey, resolvedSchedule.dayNumber]
  );

  return {
    resolvedSchedule,
    memberState,
    programSlots,
    todayRoutineDoc,
    isDayCompleted,
    completedExerciseIdSet,
    scheduleLoading,
    savingPreferences,
    hasConfiguredSchedule,
    currentDateKey,
    effectiveTotalDays: resolvedSchedule.totalDays,
    saveWeeklySchedulePreferences,
    recordCompletedDay,
    recordCompletedExercise
  };
}
