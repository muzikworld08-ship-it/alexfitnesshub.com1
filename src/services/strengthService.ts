import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  db,
  ensureFirebaseStorage,
  handleFirestoreError,
  OperationType,
  waitForVerifiedFirebaseUid,
} from "../lib/firebase";
import { STRENGTH_EXERCISES_SEED } from "../data/strengthExercisesSeed";
import { getLocalDateKey, resolveUserTimeZone } from "../utils/timezone";
import type {
  CompetitionEntry,
  FitnessCompetition,
  StrengthAchievement,
  StrengthExercise,
  StrengthLeaderboardRow,
  StrengthPeriod,
  StrengthRecord,
  StrengthSettings,
  StrengthVerificationLogEntry,
} from "../types/strength";
import {
  buildDedupeKey,
  computeRecordScore,
  DAILY_SUBMISSION_LIMIT,
} from "../utils/strengthScoring";

const COL_EXERCISES = "strength_exercises";
const COL_RECORDS = "strength_records";
const COL_LEADERBOARDS = "strength_leaderboards";
const COL_COMPETITIONS = "fitness_competitions";
const COL_COMP_ENTRIES = "competition_entries";
const COL_ACHIEVEMENTS = "strength_achievements";
const COL_VERIFY_LOG = "strength_verification_log";
const COL_SETTINGS = "strength_settings";

const MAX_EVIDENCE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_EVIDENCE_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|jpg|gif|webp|heic|heif)$/i;
const ALLOWED_VIDEO_MIME = /^video\/(mp4|webm|quicktime|x-m4v|3gpp)$/i;

function inferEvidenceMimeType(file: File): string {
  if (file.type && (ALLOWED_IMAGE_MIME.test(file.type) || ALLOWED_VIDEO_MIME.test(file.type))) {
    return file.type.toLowerCase();
  }
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    heic: "image/heic",
    heif: "image/heif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    m4v: "video/x-m4v",
    "3gp": "video/3gpp",
  };
  return map[ext] || "";
}

export function getPeriodBucketKey(period: StrengthPeriod, isoDate = new Date().toISOString()): string {
  if (period === "all_time") return "all_time";
  const d = new Date(isoDate);
  if (period === "monthly") {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getUTCDay() + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export async function listStrengthExercises(includeDisabled = false): Promise<StrengthExercise[]> {
  try {
    const snap = await getDocs(collection(db, COL_EXERCISES));
    if (snap.empty) {
      return includeDisabled ? STRENGTH_EXERCISES_SEED : STRENGTH_EXERCISES_SEED.filter((e) => e.enabled);
    }
    const items = snap.docs.map((d) => ({ ...(d.data() as StrengthExercise), id: d.id }));
    return includeDisabled ? items : items.filter((e) => e.enabled !== false);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL_EXERCISES);
    return includeDisabled ? STRENGTH_EXERCISES_SEED : STRENGTH_EXERCISES_SEED.filter((e) => e.enabled);
  }
}

export async function seedStrengthExercisesToFirestore(): Promise<number> {
  let count = 0;
  for (const ex of STRENGTH_EXERCISES_SEED) {
    await setDoc(doc(db, COL_EXERCISES, ex.id), { ...ex, updatedAt: serverTimestamp() }, { merge: true });
    count++;
  }
  return count;
}

export async function saveStrengthExercise(ex: StrengthExercise): Promise<void> {
  await setDoc(doc(db, COL_EXERCISES, ex.id), { ...ex, updatedAt: serverTimestamp() }, { merge: true });
}

export async function loadStrengthSettings(): Promise<StrengthSettings> {
  const defaults: StrengthSettings = {
    requireEvidenceAboveKg: 100,
    requireEvidenceAboveReps: 30,
    dailySubmissionLimit: DAILY_SUBMISSION_LIMIT,
  };
  try {
    const snap = await getDoc(doc(db, COL_SETTINGS, "global"));
    if (!snap.exists()) return defaults;
    return { ...defaults, ...(snap.data() as Partial<StrengthSettings>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${COL_SETTINGS}/global`);
    return defaults;
  }
}

export async function saveStrengthSettings(settings: StrengthSettings): Promise<void> {
  await setDoc(doc(db, COL_SETTINGS, "global"), { ...settings, updatedAt: serverTimestamp() }, { merge: true });
}

export async function uploadStrengthEvidence(
  userId: string,
  file: File
): Promise<{ url: string; type: "image" | "video" }> {
  const verifiedUid = await waitForVerifiedFirebaseUid(userId, 4000);
  if (!verifiedUid || verifiedUid !== userId) {
    throw new Error("Please sign in again before uploading evidence.");
  }

  const contentType = inferEvidenceMimeType(file);
  const isVideo = ALLOWED_VIDEO_MIME.test(contentType);
  const isImage = ALLOWED_IMAGE_MIME.test(contentType);
  if (!isVideo && !isImage) {
    throw new Error("Evidence must be a supported image (PNG, JPG, WebP, GIF, HEIC) or video (MP4, MOV, WebM).");
  }
  if (isImage && file.size > MAX_EVIDENCE_IMAGE_BYTES) {
    throw new Error("Image evidence must be 10 MB or smaller.");
  }
  if (isVideo && file.size > MAX_EVIDENCE_VIDEO_BYTES) {
    throw new Error("Video evidence must be 50 MB or smaller.");
  }
  if (file.size <= 0) {
    throw new Error("Selected evidence file is empty.");
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60) || "evidence";
  const path = `strength-evidence/${verifiedUid}/${Date.now()}_${safeName}`;
  const activeStorage = await ensureFirebaseStorage();
  if (!activeStorage) {
    throw new Error("Firebase Storage is not initialized.");
  }
  const storageRef = ref(activeStorage, path);
  try {
    await uploadBytes(storageRef, file, { contentType });
    const url = await getDownloadURL(storageRef);
    return { url, type: isVideo ? "video" : "image" };
  } catch (err: unknown) {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "storage/unauthorized") {
      throw new Error(
        "Upload blocked by Firebase Storage rules. Make sure you are signed in and the updated storage.rules file is published in Firebase Console."
      );
    }
    throw err instanceof Error ? err : new Error("Evidence upload failed. Please try again.");
  }
}

export async function submitStrengthRecord(params: {
  userId: string;
  username: string;
  userPhotoUrl?: string;
  gender?: "male" | "female" | "unspecified";
  exercise: StrengthExercise;
  weightKg?: number | null;
  reps?: number | null;
  durationSec?: number | null;
  bodyweightKg?: number | null;
  evidenceUrl?: string | null;
  evidenceType?: "image" | "video" | null;
  notes?: string;
}): Promise<StrengthRecord> {
  const { userId, exercise } = params;
  const dateKey = getLocalDateKey(Date.now(), resolveUserTimeZone());

  // Enforce daily submission cap (max 5/day)
  try {
    const todayQ = query(
      collection(db, COL_RECORDS),
      where("userId", "==", userId),
      where("dateKey", "==", dateKey),
      limit(10)
    );
    const todaySnap = await getDocs(todayQ);
    const activeToday = todaySnap.docs.filter((d) => d.data().verificationStatus !== "deleted").length;
    if (activeToday >= DAILY_SUBMISSION_LIMIT) {
      throw new Error(`Daily limit reached (${DAILY_SUBMISSION_LIMIT} submissions per day).`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("Daily limit")) throw err;
  }

  const scored = computeRecordScore({
    exercise,
    weightKg: params.weightKg,
    reps: params.reps,
    durationSec: params.durationSec,
  });

  if (scored.score <= 0) {
    throw new Error("Please enter a valid positive result.");
  }

  const dedupeKey = buildDedupeKey(userId, exercise.id, dateKey, scored.score);
  try {
    const dupQ = query(
      collection(db, COL_RECORDS),
      where("userId", "==", userId),
      where("dedupeKey", "==", dedupeKey),
      limit(2)
    );
    const dupSnap = await getDocs(dupQ);
    if (dupSnap.docs.some((d) => d.data().verificationStatus !== "deleted")) {
      throw new Error("You already submitted this exact result today.");
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("already submitted")) throw err;
  }

  const nowIso = new Date().toISOString();
  const payload = {
    userId,
    username: params.username || "Athlete",
    userPhotoUrl: params.userPhotoUrl || "",
    gender: params.gender || "unspecified",
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    category: exercise.category,
    metric: exercise.metric,
    weightKg: params.weightKg ?? null,
    reps: params.reps ?? null,
    durationSec: params.durationSec ?? null,
    bodyweightKg: params.bodyweightKg ?? null,
    score: scored.score,
    estimated1RM: scored.estimated1RM,
    displayValue: scored.displayValue,
    dedupeKey,
    evidenceUrl: params.evidenceUrl || null,
    evidenceType: params.evidenceType || null,
    notes: String(params.notes || "").trim().slice(0, 300),
    verificationStatus: "pending" as const,
    flaggedImplausible: scored.flaggedImplausible,
    submittedAt: nowIso,
    dateKey,
    createdAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, COL_RECORDS), payload);
    return { ...payload, id: docRef.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, COL_RECORDS);
    throw new Error("Evidence uploaded, but saving the strength record failed. Please check your connection and try again.");
  }
}

export async function listUserStrengthRecords(userId: string): Promise<StrengthRecord[]> {
  if (!userId) return [];
  try {
    const q = query(
      collection(db, COL_RECORDS),
      where("userId", "==", userId),
      orderBy("submittedAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<StrengthRecord, "id">), id: d.id }))
      .filter((r) => r.verificationStatus !== "deleted");
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COL_RECORDS}?userId=${userId}`);
    return [];
  }
}

export async function updateUnverifiedRecordNotes(recordId: string, notes: string): Promise<void> {
  await updateDoc(doc(db, COL_RECORDS, recordId), {
    notes: notes.trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  });
}

export async function listLeaderboardRows(params: {
  exerciseId: string;
  period: StrengthPeriod;
  gender?: string;
}): Promise<StrengthLeaderboardRow[]> {
  try {
    const bucket = getPeriodBucketKey(params.period);
    const q = query(
      collection(db, COL_LEADERBOARDS),
      where("exerciseId", "==", params.exerciseId),
      where("period", "==", bucket),
      orderBy("bestScore", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    let rows = snap.docs.map((d) => ({ ...(d.data() as Omit<StrengthLeaderboardRow, "id">), id: d.id }));
    if (params.gender && params.gender !== "all") {
      rows = rows.filter((r) => (r.gender || "unspecified") === params.gender);
    }
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COL_LEADERBOARDS}?exerciseId=${params.exerciseId}`);
    return [];
  }
}

export async function listAllRecordsForAdmin(statusFilter?: string): Promise<StrengthRecord[]> {
  try {
    const constraints = statusFilter && statusFilter !== "all"
      ? [where("verificationStatus", "==", statusFilter), orderBy("submittedAt", "desc"), limit(100)]
      : [orderBy("submittedAt", "desc"), limit(100)];
    const snap = await getDocs(query(collection(db, COL_RECORDS), ...constraints));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<StrengthRecord, "id">), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL_RECORDS);
    return [];
  }
}

async function writeVerificationLog(entry: Omit<StrengthVerificationLogEntry, "id" | "createdAt">): Promise<void> {
  await addDoc(collection(db, COL_VERIFY_LOG), {
    ...entry,
    createdAt: new Date().toISOString(),
    serverTime: serverTimestamp(),
  });
}

export async function listVerificationLogs(): Promise<StrengthVerificationLogEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, COL_VERIFY_LOG), orderBy("createdAt", "desc"), limit(60))
    );
    return snap.docs.map((d) => ({ ...(d.data() as Omit<StrengthVerificationLogEntry, "id">), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL_VERIFY_LOG);
    return [];
  }
}

export async function adminApproveRecord(
  record: StrengthRecord,
  actorUid: string,
  actorEmail?: string
): Promise<void> {
  const verifiedAt = new Date().toISOString();
  await updateDoc(doc(db, COL_RECORDS, record.id), {
    verificationStatus: "verified",
    verifiedBy: actorUid,
    verifiedAt,
    updatedAt: serverTimestamp(),
  });

  // Update leaderboard docs for all_time, weekly, monthly
  const periods: StrengthPeriod[] = ["all_time", "weekly", "monthly"];
  for (const period of periods) {
    const bucket = getPeriodBucketKey(period, verifiedAt);
    const lbId = `${record.exerciseId}_${bucket}_${record.userId}`;
    const lbRef = doc(db, COL_LEADERBOARDS, lbId);
    const existing = await getDoc(lbRef);
    const prevScore = existing.exists() ? Number(existing.data().bestScore) || 0 : 0;
    if (!existing.exists() || record.score >= prevScore) {
      await setDoc(lbRef, {
        exerciseId: record.exerciseId,
        category: record.category,
        period: bucket,
        userId: record.userId,
        username: record.username,
        userPhotoUrl: record.userPhotoUrl || "",
        gender: record.gender || "unspecified",
        bestScore: record.score,
        previousScore: prevScore > 0 && prevScore !== record.score ? prevScore : null,
        improvement: prevScore > 0 ? Math.round((record.score - prevScore) * 10) / 10 : 0,
        displayValue: record.displayValue,
        metric: record.metric,
        recordId: record.id,
        verifiedAt,
      });
    }
  }

  // Evaluate automatic badges
  const badgeId =
    record.category === "calisthenics"
      ? "calisthenics_athlete"
      : record.exerciseId === "ex_run_5k"
        ? "running_champion"
        : "strength_starter";
  const badgeTitle =
    badgeId === "calisthenics_athlete"
      ? "Calisthenics Athlete"
      : badgeId === "running_champion"
        ? "Running Champion"
        : "Strength Starter";

  await awardStrengthAchievement({
    userId: record.userId,
    username: record.username,
    badgeId,
    badgeTitle,
    description: `Earned for a verified ${record.exerciseName} record (${record.displayValue}).`,
    exerciseId: record.exerciseId,
    actorUid,
  });

  await writeVerificationLog({
    recordId: record.id,
    targetUserId: record.userId,
    action: "approve",
    actorUid,
    actorEmail,
  });
}

export async function adminRejectRecord(
  record: StrengthRecord,
  reason: string,
  actorUid: string,
  actorEmail?: string
): Promise<void> {
  await updateDoc(doc(db, COL_RECORDS, record.id), {
    verificationStatus: "rejected",
    rejectionReason: reason.trim() || "Evidence did not meet form or visibility requirements.",
    verifiedBy: actorUid,
    verifiedAt: new Date().toISOString(),
  });
  await writeVerificationLog({
    recordId: record.id,
    targetUserId: record.userId,
    action: "reject",
    reason: reason.trim(),
    actorUid,
    actorEmail,
  });
}

export async function adminSoftDeleteRecord(
  record: StrengthRecord,
  reason: string,
  actorUid: string,
  actorEmail?: string
): Promise<void> {
  await updateDoc(doc(db, COL_RECORDS, record.id), {
    verificationStatus: "deleted",
    deleteReason: reason.trim() || "Removed by admin.",
    verifiedBy: actorUid,
  });
  await writeVerificationLog({
    recordId: record.id,
    targetUserId: record.userId,
    action: "soft_delete",
    reason: reason.trim(),
    actorUid,
    actorEmail,
  });
}

export async function awardStrengthAchievement(params: {
  userId: string;
  username: string;
  badgeId: string;
  badgeTitle: string;
  description: string;
  exerciseId?: string;
  competitionId?: string;
  actorUid: string;
}): Promise<void> {
  const id = `${params.userId}_${params.badgeId}`;
  await setDoc(
    doc(db, COL_ACHIEVEMENTS, id),
    {
      userId: params.userId,
      username: params.username,
      badgeId: params.badgeId,
      badgeTitle: params.badgeTitle,
      description: params.description,
      exerciseId: params.exerciseId || null,
      competitionId: params.competitionId || null,
      awardedAt: new Date().toISOString(),
      awardedBy: params.actorUid,
      revoked: false,
    },
    { merge: true }
  );
}

export async function listUserAchievements(userId: string): Promise<StrengthAchievement[]> {
  if (!userId) return [];
  try {
    const q = query(
      collection(db, COL_ACHIEVEMENTS),
      where("userId", "==", userId),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<StrengthAchievement, "id">), id: d.id }))
      .filter((a) => !a.revoked);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COL_ACHIEVEMENTS}?userId=${userId}`);
    return [];
  }
}

export async function listAllAchievementsForAdmin(): Promise<StrengthAchievement[]> {
  try {
    const snap = await getDocs(query(collection(db, COL_ACHIEVEMENTS), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<StrengthAchievement, "id">), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL_ACHIEVEMENTS);
    return [];
  }
}

export async function revokeAchievement(id: string, actorUid: string, targetUserId: string): Promise<void> {
  await updateDoc(doc(db, COL_ACHIEVEMENTS, id), { revoked: true });
  await writeVerificationLog({
    recordId: id,
    targetUserId,
    action: "revoke_badge",
    actorUid,
  });
}

// Competitions
export async function listCompetitions(): Promise<FitnessCompetition[]> {
  try {
    const snap = await getDocs(query(collection(db, COL_COMPETITIONS), orderBy("startDate", "desc"), limit(30)));
    return snap.docs.map((d) => ({ ...(d.data() as Omit<FitnessCompetition, "id">), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL_COMPETITIONS);
    return [];
  }
}

export async function createOrUpdateCompetition(
  comp: Omit<FitnessCompetition, "id" | "createdAt"> & { id?: string }
): Promise<string> {
  const data = { ...comp, createdAt: new Date().toISOString(), updatedAt: serverTimestamp() };
  if (comp.id) {
    await setDoc(doc(db, COL_COMPETITIONS, comp.id), data, { merge: true });
    return comp.id;
  }
  const ref = await addDoc(collection(db, COL_COMPETITIONS), data);
  return ref.id;
}

export async function listCompetitionEntries(competitionId: string): Promise<CompetitionEntry[]> {
  try {
    const q = query(
      collection(db, COL_COMP_ENTRIES),
      where("competitionId", "==", competitionId),
      orderBy("score", "desc"),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<CompetitionEntry, "id">), id: d.id }))
      .filter((e) => e.status !== "removed");
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COL_COMP_ENTRIES}?competitionId=${competitionId}`);
    return [];
  }
}

export async function joinCompetition(params: {
  competitionId: string;
  userId: string;
  username: string;
  userPhotoUrl?: string;
}): Promise<void> {
  const id = `${params.competitionId}_${params.userId}`;
  await setDoc(
    doc(db, COL_COMP_ENTRIES, id),
    {
      competitionId: params.competitionId,
      userId: params.userId,
      username: params.username,
      userPhotoUrl: params.userPhotoUrl || "",
      score: 0,
      displayValue: "Joined",
      status: "joined",
      submittedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function closeCompetitionAndAward(
  competition: FitnessCompetition,
  actorUid: string,
  actorEmail?: string
): Promise<string[]> {
  const entries = await listCompetitionEntries(competition.id);
  const top3 = entries.slice(0, 3);
  const winnerIds = top3.map((e) => e.userId);
  await updateDoc(doc(db, COL_COMPETITIONS, competition.id), {
    status: "closed",
    winnerUserIds: winnerIds,
  });
  for (let i = 0; i < top3.length; i++) {
    const e = top3[i];
    await awardStrengthAchievement({
      userId: e.userId,
      username: e.username,
      badgeId: `comp_${competition.id}_rank_${i + 1}`,
      badgeTitle: i === 0 ? "Top Performer" : `Top ${i + 1} Finisher`,
      description: `Finished #${i + 1} in ${competition.title}.`,
      competitionId: competition.id,
      actorUid,
    });
  }
  await writeVerificationLog({
    recordId: competition.id,
    targetUserId: winnerIds[0] || "none",
    action: "close_competition",
    reason: `Closed competition with ${top3.length} winner(s).`,
    actorUid,
    actorEmail,
  });
  return winnerIds;
}

export async function removeCompetitionParticipant(entryId: string): Promise<void> {
  await updateDoc(doc(db, COL_COMP_ENTRIES, entryId), { status: "removed" });
}
