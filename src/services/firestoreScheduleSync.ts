import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Unsubscribe
} from "firebase/firestore";
import {
  cleanFirestoreData,
  db,
  getVerifiedFirebaseUid,
  waitForVerifiedFirebaseUid,
  isQuotaErrorObject,
  makeDailyRoutineDocId,
  makeExerciseCompletionDocId,
  safeFirestoreBatchCommit,
  safeFirestoreWriteWithResult,
  sanitizeFirestoreIdSegment,
  type FirestoreWriteResult,
  type WriteSyncStatus
} from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  registerFirestoreListener
} from "../lib/firestoreDiagnostics";

export type ActivityType = "WORKOUT" | "CARDIO" | "REST" | "COMBINED" | "UNASSIGNED";

export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const WEEKDAY_ORDER: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const VALID_ACTIVITY_TYPES: ActivityType[] = [
  "WORKOUT",
  "CARDIO",
  "REST",
  "COMBINED",
  "UNASSIGNED"
];

export function normalizeActivityType(raw?: unknown): ActivityType {
  const upper = String(raw || "").trim().toUpperCase();
  if (
    upper === "WORKOUT" ||
    upper === "CARDIO" ||
    upper === "REST" ||
    upper === "COMBINED" ||
    upper === "UNASSIGNED"
  ) {
    return upper;
  }
  return "WORKOUT";
}

export interface ProgramScheduleSlotDoc {
  programId: string;
  scheduleId: string;
  weekNumber?: number;
  dayOfWeek?: WeekdayKey;
  cycleDay?: number;
  dayNumber?: number;
  isOneOff?: boolean;
  activityType: ActivityType;
  title?: string;
  category?: string;
  targetMuscles?: string[];
  exercises?: any[];
  levels?: {
    beginner?: any[];
    intermediate?: any[];
    advanced?: any[];
  };
  cardioDistance?: string;
  cardioDurationMinutes?: number;
  cardioInstructions?: string;
  restNotes?: string;
  updatedBy?: string;
  updatedAt?: any;
}

export interface MemberEnrollmentDoc {
  userId: string;
  programId: string;
  startDateKey: string; // YYYY-MM-DD in member's local timezone
  timeZone: string;
  track?: string; // e.g., "men" | "women" | "beginner" | "intermediate" | "advanced"
  status: "active" | "paused" | "completed";
  totalDays: number;
  updatedAt?: any;
}

export interface MemberWeeklyDayConfig {
  activityType: ActivityType;
  title?: string;
  note?: string;
}

export interface MemberWeeklyScheduleDoc {
  userId: string;
  programId: string;
  trainingDaysPerWeek: number; // e.g., 3, 4, 5, 6, 7
  selectedTrainingDays: WeekdayKey[]; // e.g., ["mon", "wed", "fri"] or ["sun", "tue", "thu"]
  weekdayOverrides?: Partial<Record<WeekdayKey, MemberWeeklyDayConfig>>;
  dateOverrides?: Record<string, MemberWeeklyDayConfig>; // YYYY-MM-DD -> custom day override
  timeZone?: string;
  updatedBy?: string;
  updatedAt?: any;
}

export interface MemberDailyRoutineDoc {
  id?: string;
  userId: string;
  programId: string;
  dateKey: string; // YYYY-MM-DD
  dayNumber: number;
  cycleDay: number;
  activityType: ActivityType;
  title?: string;
  completed: boolean;
  completedAtIso?: string;
  caloriesBurned?: number;
  durationMinutes?: number;
  completedExerciseIds?: string[];
  timeZone?: string;
  updatedAt?: any;
}

export interface CompletedExerciseDoc {
  id?: string;
  userId: string;
  programId: string;
  levelId?: "beginner" | "intermediate" | "advanced";
  entryId?: string;
  dateKey: string;
  dayNumber: number;
  exerciseId: string;
  exerciseName: string;
  setsCompleted?: number;
  repsCompleted?: string;
  durationSeconds?: number;
  completedAtIso: string;
  updatedAt?: any;
}

export interface CloudSyncSnapshot {
  status: WriteSyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  pendingCount: number;
  queueSize: number;
}

interface PendingSyncItem {
  id: string;
  run: () => Promise<FirestoreWriteResult>;
}

const syncSnapshot: CloudSyncSnapshot = {
  status: "idle",
  lastSyncedAt: null,
  lastError: null,
  pendingCount: 0,
  queueSize: 0
};

const syncListeners = new Set<(snap: CloudSyncSnapshot) => void>();
const pendingRetryQueue: PendingSyncItem[] = [];

function emitSyncSnapshot() {
  const copy: CloudSyncSnapshot = {
    ...syncSnapshot,
    queueSize: pendingRetryQueue.length
  };
  syncListeners.forEach((cb) => {
    try {
      cb(copy);
    } catch {}
  });
}

export function getCloudSyncSnapshot(): CloudSyncSnapshot {
  return { ...syncSnapshot, queueSize: pendingRetryQueue.length };
}

export function subscribeCloudSyncStatus(cb: (snap: CloudSyncSnapshot) => void): () => void {
  syncListeners.add(cb);
  try {
    cb(getCloudSyncSnapshot());
  } catch {}
  return () => {
    syncListeners.delete(cb);
  };
}

function enqueueRetryItem(id: string, run: () => Promise<FirestoreWriteResult>) {
  const idx = pendingRetryQueue.findIndex((item) => item.id === id);
  if (idx >= 0) {
    pendingRetryQueue[idx] = { id, run };
  } else {
    pendingRetryQueue.push({ id, run });
  }
  syncSnapshot.queueSize = pendingRetryQueue.length;
  emitSyncSnapshot();
}

function removeRetryItem(id: string) {
  const idx = pendingRetryQueue.findIndex((item) => item.id === id);
  if (idx >= 0) {
    pendingRetryQueue.splice(idx, 1);
  }
  syncSnapshot.queueSize = pendingRetryQueue.length;
}

async function trackedWrite(
  retryKey: string,
  operation: () => Promise<FirestoreWriteResult>
): Promise<FirestoreWriteResult> {
  syncSnapshot.pendingCount += 1;
  syncSnapshot.status = "pending";
  emitSyncSnapshot();

  try {
    const res = await operation();
    syncSnapshot.pendingCount = Math.max(0, syncSnapshot.pendingCount - 1);

    if (res.ok) {
      removeRetryItem(retryKey);
      syncSnapshot.lastSyncedAt = new Date().toISOString();
      syncSnapshot.lastError = null;
      syncSnapshot.status = syncSnapshot.pendingCount > 0 || pendingRetryQueue.length > 0 ? "pending" : "synced";
    } else if (res.pendingSync) {
      enqueueRetryItem(retryKey, operation);
      syncSnapshot.lastError = res.error || "Pending cloud retry";
      syncSnapshot.status = "pending";
    } else {
      enqueueRetryItem(retryKey, operation);
      syncSnapshot.lastError = res.error || "Cloud sync failed";
      syncSnapshot.status = "error";
    }

    emitSyncSnapshot();
    return res;
  } catch (err: any) {
    syncSnapshot.pendingCount = Math.max(0, syncSnapshot.pendingCount - 1);
    const msg = err?.message || String(err);
    enqueueRetryItem(retryKey, operation);
    syncSnapshot.lastError = msg;
    syncSnapshot.status = isQuotaErrorObject(err) ? "pending" : "error";
    emitSyncSnapshot();
    return { ok: false, pendingSync: isQuotaErrorObject(err), error: msg };
  }
}

export async function retryPendingCloudSyncs(): Promise<{ attempted: number; succeeded: number; remaining: number }> {
  const snapshot = [...pendingRetryQueue];
  if (snapshot.length === 0) {
    if (syncSnapshot.status === "error") {
      syncSnapshot.status = syncSnapshot.lastSyncedAt ? "synced" : "idle";
      syncSnapshot.lastError = null;
      emitSyncSnapshot();
    }
    return { attempted: 0, succeeded: 0, remaining: 0 };
  }

  let succeeded = 0;
  for (const item of snapshot) {
    const res = await trackedWrite(item.id, item.run);
    if (res.ok) {
      succeeded += 1;
    }
  }
  return {
    attempted: snapshot.length,
    succeeded,
    remaining: pendingRetryQueue.length
  };
}

/**
 * Persist or update a member's program enrollment record with real serverTimestamp().
 */
export async function saveMemberEnrollment(
  uid: string,
  enrollment: Omit<MemberEnrollmentDoc, "userId" | "updatedAt">
): Promise<FirestoreWriteResult> {
  if (!uid || !enrollment?.programId) {
    return { ok: false, pendingSync: false, error: "uid and programId are required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, pendingSync: false, error: "Please sign in with your account to sync to Cloud Firestore." };
  }

  const progKey = sanitizeFirestoreIdSegment(enrollment.programId);
  const retryKey = `enrollment:${verifiedUid}:${progKey}`;
  return trackedWrite(retryKey, async () => {
    const docRef = doc(db, "users", verifiedUid, "enrollments", progKey);
    return await safeFirestoreWriteWithResult(docRef, {
      ...enrollment,
      userId: verifiedUid,
      programId: progKey
    }, { merge: true, addUpdatedAt: true });
  });
}

/**
 * Persist a member's personalized weekly training frequency & weekday overrides.
 */
export async function saveMemberWeeklySchedule(
  uid: string,
  schedule: Omit<MemberWeeklyScheduleDoc, "userId" | "updatedAt">
): Promise<FirestoreWriteResult> {
  if (!uid || !schedule?.programId) {
    return { ok: false, pendingSync: false, error: "uid and programId are required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, pendingSync: false, error: "Please sign in with your account to sync to Cloud Firestore." };
  }

  const progKey = sanitizeFirestoreIdSegment(schedule.programId);
  const selectedDays = Array.isArray(schedule.selectedTrainingDays)
    ? schedule.selectedTrainingDays.filter((d): d is WeekdayKey => WEEKDAY_ORDER.includes(d))
    : [];
  const trainingDaysPerWeek = Math.max(
    1,
    Math.min(7, Number(schedule.trainingDaysPerWeek) || selectedDays.length || 6)
  );

  const normalizedWeekdayOverrides: Partial<Record<WeekdayKey, MemberWeeklyDayConfig>> = {};
  if (schedule.weekdayOverrides && typeof schedule.weekdayOverrides === "object") {
    for (const dayKey of WEEKDAY_ORDER) {
      const cfg = schedule.weekdayOverrides[dayKey];
      if (cfg && typeof cfg === "object") {
        normalizedWeekdayOverrides[dayKey] = {
          activityType: normalizeActivityType(cfg.activityType),
          ...(cfg.title ? { title: String(cfg.title).slice(0, 120) } : {}),
          ...(cfg.note ? { note: String(cfg.note).slice(0, 300) } : {})
        };
      }
    }
  }

  const normalizedDateOverrides: Record<string, MemberWeeklyDayConfig> = {};
  if (schedule.dateOverrides && typeof schedule.dateOverrides === "object") {
    for (const [dateKey, cfg] of Object.entries(schedule.dateOverrides)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && cfg && typeof cfg === "object") {
        normalizedDateOverrides[dateKey] = {
          activityType: normalizeActivityType(cfg.activityType),
          ...(cfg.title ? { title: String(cfg.title).slice(0, 120) } : {}),
          ...(cfg.note ? { note: String(cfg.note).slice(0, 300) } : {})
        };
      }
    }
  }

  const retryKey = `weeklySchedule:${verifiedUid}:${progKey}`;
  return trackedWrite(retryKey, async () => {
    const docRef = doc(db, "users", verifiedUid, "weeklySchedules", progKey);
    return await safeFirestoreWriteWithResult(docRef, {
      userId: verifiedUid,
      programId: progKey,
      trainingDaysPerWeek,
      selectedTrainingDays: selectedDays,
      weekdayOverrides: normalizedWeekdayOverrides,
      dateOverrides: normalizedDateOverrides,
      ...(schedule.timeZone ? { timeZone: schedule.timeZone } : {}),
      ...(schedule.updatedBy ? { updatedBy: schedule.updatedBy } : {})
    }, { merge: true, addUpdatedAt: true });
  });
}

/**
 * Record a member's daily routine status with transactional protection:
 * If a historical routine document already has `completed: true`, subsequent updates
 * (for example viewing the day or updating title/metadata) NEVER revert `completed` back to `false`.
 */
export async function recordMemberDailyRoutine(
  uid: string,
  routine: Omit<MemberDailyRoutineDoc, "userId" | "updatedAt">
): Promise<FirestoreWriteResult> {
  if (!uid || !routine?.programId || !routine?.dateKey) {
    return { ok: false, pendingSync: false, error: "uid, programId, and dateKey are required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, pendingSync: false, error: "Sign in required for Cloud Firestore sync." };
  }

  const progKey = sanitizeFirestoreIdSegment(routine.programId);
  const routineId = makeDailyRoutineDocId(progKey, routine.dateKey, routine.dayNumber || 1);
  const retryKey = `dailyRoutine:${verifiedUid}:${routineId}`;

  return trackedWrite(retryKey, async () => {
    try {
      const docRef = doc(db, "users", verifiedUid, "dailyRoutines", routineId);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        const prev = snap.exists() ? snap.data() : null;
        const alreadyCompleted = Boolean(prev?.completed);
        const nextCompleted = alreadyCompleted ? true : Boolean(routine.completed);
        const mergedExerciseIds = Array.from(
          new Set([
            ...(Array.isArray(prev?.completedExerciseIds) ? prev.completedExerciseIds : []),
            ...(Array.isArray(routine.completedExerciseIds) ? routine.completedExerciseIds : [])
          ])
        );

        const payload = cleanFirestoreData({
          userId: verifiedUid,
          programId: progKey,
          dateKey: routine.dateKey,
          dayNumber: Math.max(1, Math.floor(routine.dayNumber || 1)),
          cycleDay: Math.max(1, Math.min(7, Math.floor(routine.cycleDay || 1))),
          activityType: normalizeActivityType(routine.activityType),
          ...(routine.title ? { title: String(routine.title).slice(0, 140) } : {}),
          completed: nextCompleted,
          completedAtIso: prev?.completedAtIso || routine.completedAtIso || (nextCompleted ? new Date().toISOString() : undefined),
          ...(typeof routine.caloriesBurned === "number" ? { caloriesBurned: routine.caloriesBurned } : {}),
          ...(typeof routine.durationMinutes === "number" ? { durationMinutes: routine.durationMinutes } : {}),
          completedExerciseIds: mergedExerciseIds,
          ...(routine.timeZone ? { timeZone: routine.timeZone } : {}),
          updatedAt: serverTimestamp()
        });

        tx.set(docRef, payload, { merge: true });
      });
      return { ok: true, pendingSync: false, docPath: `users/${uid}/dailyRoutines/${routineId}` };
    } catch (err: any) {
      if (isQuotaErrorObject(err)) {
        return {
          ok: false,
          pendingSync: true,
          code: "resource-exhausted",
          error: "Cloud Firestore quota reached; queued for retry."
        };
      }
      return {
        ok: false,
        pendingSync: false,
        code: err?.code ? String(err.code) : "transaction-failed",
        error: err?.message || "Failed saving daily routine"
      };
    }
  });
}

/**
 * Idempotent per-exercise completion record (`{programId}_{dateKey}_{exerciseId}`).
 * Call ONLY on explicit user completion interactions (never automatically on mount).
 */
export async function recordMemberExerciseCompletion(
  uid: string,
  record: Omit<CompletedExerciseDoc, "userId" | "updatedAt">
): Promise<FirestoreWriteResult> {
  if (!uid || !record?.programId || !record?.dateKey || !record?.exerciseId) {
    return { ok: false, pendingSync: false, error: "uid, programId, dateKey, and exerciseId are required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, pendingSync: false, error: "Sign in required for Cloud Firestore sync." };
  }

  const progKey = sanitizeFirestoreIdSegment(record.programId);
  const completionId = record.levelId
    ? `${progKey}_${record.levelId}_${Math.max(1, Math.floor(Number(record.dayNumber) || 1))}_${sanitizeFirestoreIdSegment(record.entryId || record.exerciseId)}`
    : makeExerciseCompletionDocId(progKey, record.dateKey, record.exerciseId);
  const retryKey = `completedEx:${verifiedUid}:${completionId}`;

  return trackedWrite(retryKey, async () => {
    const docRef = doc(db, "users", verifiedUid, "completedExercises", completionId);
    return await safeFirestoreWriteWithResult(docRef, {
      ...record,
      userId: verifiedUid,
      programId: progKey,
      ...(record.levelId ? { levelId: record.levelId } : {}),
      ...(record.entryId ? { entryId: String(record.entryId) } : {}),
      exerciseId: String(record.exerciseId),
      exerciseName: String(record.exerciseName || "Exercise").slice(0, 120),
      completedAtIso: record.completedAtIso || new Date().toISOString()
    }, { merge: true, addUpdatedAt: true });
  });
}

/**
 * Granular per-slot schedule write to `programs/{programId}/schedules/{scheduleId}`
 * instead of overwriting giant whole-program blobs on every edit.
 */
export async function saveProgramScheduleSlot(
  programId: string,
  scheduleId: string,
  slotData: Omit<ProgramScheduleSlotDoc, "programId" | "scheduleId" | "updatedAt">
): Promise<FirestoreWriteResult> {
  if (!programId || !scheduleId) {
    return { ok: false, pendingSync: false, error: "programId and scheduleId are required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }

  const progKey = sanitizeFirestoreIdSegment(programId);
  const slotKey = sanitizeFirestoreIdSegment(scheduleId);
  const retryKey = `programSlot:${progKey}:${slotKey}`;

  return trackedWrite(retryKey, async () => {
    const progRef = doc(db, "programs", progKey);
    const slotRef = doc(db, "programs", progKey, "schedules", slotKey);
    return await safeFirestoreBatchCommit([
      {
        docRef: progRef,
        data: {
          programId: progKey,
          lastScheduleUpdatedAt: new Date().toISOString()
        },
        merge: true
      },
      {
        docRef: slotRef,
        data: {
          ...slotData,
          programId: progKey,
          scheduleId: slotKey,
          activityType: normalizeActivityType(slotData.activityType)
        },
        merge: true
      }
    ]);
  });
}

export async function saveProgramScheduleWeekBatch(
  programId: string,
  slots: Array<{ scheduleId: string; data: Omit<ProgramScheduleSlotDoc, "programId" | "scheduleId" | "updatedAt"> }>
): Promise<FirestoreWriteResult> {
  if (!programId || !Array.isArray(slots) || slots.length === 0) {
    return { ok: false, pendingSync: false, error: "programId and non-empty slots array required." };
  }
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore is not initialized." };
  }

  const progKey = sanitizeFirestoreIdSegment(programId);
  const retryKey = `programWeekBatch:${progKey}:${slots.map((s) => s.scheduleId).join("_").slice(0, 40)}`;
  return trackedWrite(retryKey, async () => {
    const ops = [
      {
        docRef: doc(db, "programs", progKey),
        data: {
          programId: progKey,
          lastScheduleUpdatedAt: new Date().toISOString()
        },
        merge: true
      },
      ...slots.map((slot) => {
        const slotKey = sanitizeFirestoreIdSegment(slot.scheduleId);
        return {
          docRef: doc(db, "programs", progKey, "schedules", slotKey),
          data: {
            ...slot.data,
            programId: progKey,
            scheduleId: slotKey,
            activityType: normalizeActivityType(slot.data.activityType)
          },
          merge: true
        };
      })
    ];
    return await safeFirestoreBatchCommit(ops);
  });
}

export interface SubscribedMemberScheduleState {
  enrollment: MemberEnrollmentDoc | null;
  weeklySchedule: MemberWeeklyScheduleDoc | null;
  dailyRoutines: Record<string, MemberDailyRoutineDoc>; // dateKey -> doc
}

/**
 * Subscribe to a member's real-time enrollment, weekly schedule preferences, and daily routine records.
 * Returns a single cleanup unsubscribe callback.
 */
export function subscribeMemberSchedule(
  uid: string,
  programId: string,
  onUpdate: (state: SubscribedMemberScheduleState) => void,
  onError?: (error: Error) => void
): () => void {
  if (!db || !uid || !programId || !getVerifiedFirebaseUid()) {
    return () => {};
  }

  const progKey = sanitizeFirestoreIdSegment(programId);
  const currentState: SubscribedMemberScheduleState = {
    enrollment: null,
    weeklySchedule: null,
    dailyRoutines: {}
  };

  const emit = () => {
    onUpdate({
      enrollment: currentState.enrollment,
      weeklySchedule: currentState.weeklySchedule,
      dailyRoutines: { ...currentState.dailyRoutines }
    });
  };

  const handleErr = (colPath: string) => (err: any) => {
    const code = String(err?.code || "unknown");
    const msg = String(err?.message || err || "Listener error");
    recordFirestoreError(colPath, code, msg, isQuotaErrorObject(err));
    if (onError) onError(err instanceof Error ? err : new Error(String(err)));
  };

  const unsubs: Unsubscribe[] = [];
  const unregisterFns: Array<() => void> = [];

  try {
    unregisterFns.push(registerFirestoreListener(`users/${uid}/enrollments`));
    unsubs.push(
      onSnapshot(
        doc(db, "users", uid, "enrollments", progKey),
        (snap) => {
          recordFirestoreRead(`users/${uid}/enrollments`, 1);
          recordFirestoreSuccess();
          currentState.enrollment = snap.exists() ? (snap.data() as MemberEnrollmentDoc) : null;
          emit();
        },
        handleErr(`users/${uid}/enrollments`)
      )
    );

    unregisterFns.push(registerFirestoreListener(`users/${uid}/weeklySchedules`));
    unsubs.push(
      onSnapshot(
        doc(db, "users", uid, "weeklySchedules", progKey),
        (snap) => {
          recordFirestoreRead(`users/${uid}/weeklySchedules`, 1);
          recordFirestoreSuccess();
          currentState.weeklySchedule = snap.exists() ? (snap.data() as MemberWeeklyScheduleDoc) : null;
          emit();
        },
        handleErr(`users/${uid}/weeklySchedules`)
      )
    );

    const routinesQuery = query(
      collection(db, "users", uid, "dailyRoutines"),
      where("programId", "==", progKey),
      limit(30)
    );
    unregisterFns.push(registerFirestoreListener(`users/${uid}/dailyRoutines`));
    unsubs.push(
      onSnapshot(
        routinesQuery,
        (snap) => {
          recordFirestoreRead(`users/${uid}/dailyRoutines`, snap.size || 1);
          recordFirestoreSuccess();
          const map: Record<string, MemberDailyRoutineDoc> = {};
          snap.forEach((docSnap) => {
            const data = docSnap.data() as MemberDailyRoutineDoc;
            if (data?.dateKey) {
              map[data.dateKey] = { ...data, id: docSnap.id };
            }
          });
          currentState.dailyRoutines = map;
          emit();
        },
        handleErr(`users/${uid}/dailyRoutines`)
      )
    );
  } catch (err) {
    handleErr(`users/${uid}/dailyRoutines`)(err);
  }

  return () => {
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
    unregisterFns.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  };
}

/**
 * Subscribe in real-time to `programs/{programId}/schedules`.
 */
export function subscribeProgramSchedules(
  programId: string,
  onUpdate: (slots: Record<string, ProgramScheduleSlotDoc>) => void,
  onError?: (error: Error) => void
): () => void {
  if (!db || !programId) return () => {};
  const progKey = sanitizeFirestoreIdSegment(programId);

  try {
    const unregister = registerFirestoreListener(`programs/${progKey}/schedules`);
    const unsub = onSnapshot(
      collection(db, "programs", progKey, "schedules"),
      (snap) => {
        recordFirestoreRead(`programs/${progKey}/schedules`, snap.size || 1);
        recordFirestoreSuccess();
        const result: Record<string, ProgramScheduleSlotDoc> = {};
        snap.forEach((d) => {
          result[d.id] = { ...(d.data() as ProgramScheduleSlotDoc), scheduleId: d.id, programId: progKey };
        });
        onUpdate(result);
      },
      (err) => {
        recordFirestoreError(`programs/${progKey}/schedules`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
        if (onError) onError(err instanceof Error ? err : new Error(String(err)));
      }
    );
    return () => {
      try { unsub(); } catch {}
      unregister();
    };
  } catch (err) {
    if (onError) onError(err instanceof Error ? err : new Error(String(err)));
    return () => {};
  }
}

/**
 * Subscribe in real-time to `users/{uid}/completedExercises` scoped to a program.
 */
export function subscribeMemberCompletedExercises(
  uid: string,
  programId: string,
  onUpdate: (records: CompletedExerciseDoc[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (!db || !uid || !programId || !getVerifiedFirebaseUid()) return () => {};
  const progKey = sanitizeFirestoreIdSegment(programId);

  try {
    const q = query(
      collection(db, "users", uid, "completedExercises"),
      where("programId", "==", progKey),
      limit(200)
    );
    const unregister = registerFirestoreListener(`users/${uid}/completedExercises`);
    const unsub = onSnapshot(
      q,
      (snap) => {
        recordFirestoreRead(`users/${uid}/completedExercises`, snap.size || 1);
        recordFirestoreSuccess();
        const list: CompletedExerciseDoc[] = [];
        snap.forEach((d) => {
          list.push({ ...(d.data() as CompletedExerciseDoc), id: d.id });
        });
        onUpdate(list);
      },
      (err) => {
        recordFirestoreError(`users/${uid}/completedExercises`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
        if (onError) onError(err instanceof Error ? err : new Error(String(err)));
      }
    );
    return () => {
      try { unsub(); } catch {}
      unregister();
    };
  } catch (err) {
    if (onError) onError(err instanceof Error ? err : new Error(String(err)));
    return () => {};
  }
}

/**
 * One-time read of a member's enrollment + weekly schedule + completed routines (used by admin preview).
 */
export async function readAllMemberScheduleData(
  uid: string,
  programId: string
): Promise<SubscribedMemberScheduleState> {
  if (!db || !uid || !programId || !getVerifiedFirebaseUid()) {
    return { enrollment: null, weeklySchedule: null, dailyRoutines: {} };
  }
  const progKey = sanitizeFirestoreIdSegment(programId);
  try {
    const [enrSnap, weeklySnap, routinesSnap] = await Promise.all([
      getDoc(doc(db, "users", uid, "enrollments", progKey)),
      getDoc(doc(db, "users", uid, "weeklySchedules", progKey)),
      getDocs(query(collection(db, "users", uid, "dailyRoutines"), where("programId", "==", progKey), limit(30)))
    ]);

    recordFirestoreRead(`users/${uid}/enrollments`, 1);
    recordFirestoreRead(`users/${uid}/weeklySchedules`, 1);
    recordFirestoreRead(`users/${uid}/dailyRoutines`, routinesSnap.size || 1);
    recordFirestoreSuccess();

    const dailyRoutines: Record<string, MemberDailyRoutineDoc> = {};
    routinesSnap.forEach((d) => {
      const data = d.data() as MemberDailyRoutineDoc;
      if (data?.dateKey) {
        dailyRoutines[data.dateKey] = { ...data, id: d.id };
      }
    });

    return {
      enrollment: enrSnap.exists() ? (enrSnap.data() as MemberEnrollmentDoc) : null,
      weeklySchedule: weeklySnap.exists() ? (weeklySnap.data() as MemberWeeklyScheduleDoc) : null,
      dailyRoutines
    };
  } catch (err: any) {
    recordFirestoreError(`users/${uid}/dailyRoutines`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    console.warn("[readAllMemberScheduleData] Notice:", err);
    return { enrollment: null, weeklySchedule: null, dailyRoutines: {} };
  }
}
