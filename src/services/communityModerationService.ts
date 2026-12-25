import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";

export type ReportReason =
  | "harassment"
  | "spam"
  | "inappropriate"
  | "health_misinfo"
  | "other";

export const REPORT_REASON_OPTIONS: { value: ReportReason; label: string }[] = [
  { value: "harassment", label: "Harassment or abuse" },
  { value: "spam", label: "Spam or promotion" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "health_misinfo", label: "Unsafe health claim" },
  { value: "other", label: "Other" },
];

export interface BlockedUserDoc {
  blockedUserId: string;
  displayName?: string;
  createdAt: string;
}

export interface CommunityReportDoc {
  reportId: string;
  postId: string;
  postAuthorId: string;
  postSnippet: string;
  reason: ReportReason;
  note: string;
  reporterId: string;
  reporterName?: string;
  status: "open" | "dismissed" | "post_deleted";
  createdAt: string;
  updatedAt: string;
}

const LOCAL_BLOCKED_PREFIX = "afh_blocked_users_v1_";

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

export function loadLocalBlockedUsers(uid?: string): BlockedUserDoc[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_BLOCKED_PREFIX}${sanitizeId(uid || "guest")}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalBlockedUsers(uid: string | undefined, list: BlockedUserDoc[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${LOCAL_BLOCKED_PREFIX}${sanitizeId(uid || "guest")}`,
      JSON.stringify(list)
    );
  } catch {}
}

export async function fetchBlockedUsers(uid?: string): Promise<BlockedUserDoc[]> {
  const local = loadLocalBlockedUsers(uid);
  if (!uid || uid === "guest" || !db || isMockFirebase) return local;
  const safeUid = sanitizeId(uid);
  try {
    const snap = await getDocs(
      query(collection(db, "users", safeUid, "blockedUsers"), limit(100))
    );
    recordFirestoreRead(`users/${safeUid}/blockedUsers`, snap.size || 1);
    recordFirestoreSuccess();
    const list = snap.docs.map((d) => d.data() as BlockedUserDoc);
    saveLocalBlockedUsers(uid, list);
    return list;
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUid}/blockedUsers`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    return local;
  }
}

export async function blockCommunityUser(params: {
  uid: string;
  blockedUserId: string;
  displayName?: string;
}): Promise<BlockedUserDoc[]> {
  const safeUid = sanitizeId(params.uid);
  const safeBlockedId = sanitizeId(params.blockedUserId);
  if (!safeUid || !safeBlockedId || safeUid === safeBlockedId) {
    return loadLocalBlockedUsers(params.uid);
  }

  const record: BlockedUserDoc = {
    blockedUserId: safeBlockedId,
    displayName: String(params.displayName || "Member").slice(0, 80),
    createdAt: new Date().toISOString(),
  };

  const current = loadLocalBlockedUsers(params.uid).filter(
    (b) => b.blockedUserId !== safeBlockedId
  );
  const next = [record, ...current];
  saveLocalBlockedUsers(params.uid, next);

  if (db && !isMockFirebase && params.uid !== "guest") {
    try {
      await setDoc(doc(db, "users", safeUid, "blockedUsers", safeBlockedId), record);
      recordFirestoreWrite(`users/${safeUid}/blockedUsers`, 1);
      recordFirestoreSuccess();
    } catch (err: any) {
      recordFirestoreError(
        `users/${safeUid}/blockedUsers`,
        String(err?.code || "unknown"),
        String(err?.message || err),
        isQuotaErrorObject(err)
      );
      throw err;
    }
  }
  return next;
}

export async function unblockCommunityUser(params: {
  uid: string;
  blockedUserId: string;
}): Promise<BlockedUserDoc[]> {
  const safeUid = sanitizeId(params.uid);
  const safeBlockedId = sanitizeId(params.blockedUserId);
  const next = loadLocalBlockedUsers(params.uid).filter(
    (b) => b.blockedUserId !== safeBlockedId
  );
  saveLocalBlockedUsers(params.uid, next);

  if (db && !isMockFirebase && params.uid !== "guest") {
    try {
      await deleteDoc(doc(db, "users", safeUid, "blockedUsers", safeBlockedId));
      recordFirestoreWrite(`users/${safeUid}/blockedUsers`, 1);
      recordFirestoreSuccess();
    } catch (err: any) {
      recordFirestoreError(
        `users/${safeUid}/blockedUsers`,
        String(err?.code || "unknown"),
        String(err?.message || err),
        isQuotaErrorObject(err)
      );
      throw err;
    }
  }
  return next;
}

/**
 * Submits a community report to its own top-level collection (works for all signed-in users).
 */
export async function submitCommunityReport(params: {
  postId: string;
  postAuthorId: string;
  postSnippet: string;
  reason: ReportReason;
  note: string;
  reporterId: string;
  reporterName?: string;
}): Promise<CommunityReportDoc> {
  const nowIso = new Date().toISOString();
  const safePostId = sanitizeId(params.postId);
  const safeReporterId = sanitizeId(params.reporterId);
  const reportId = sanitizeId(`rep_${Date.now()}_${safePostId.slice(0, 24)}`);

  const docData: CommunityReportDoc = {
    reportId,
    postId: safePostId,
    postAuthorId: sanitizeId(params.postAuthorId),
    postSnippet: String(params.postSnippet || "").trim().slice(0, 200),
    reason: params.reason,
    note: String(params.note || "").trim().slice(0, 300),
    reporterId: safeReporterId,
    ...(params.reporterName ? { reporterName: String(params.reporterName).slice(0, 80) } : {}),
    status: "open",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore connection required to submit a report.");
  }

  try {
    await setDoc(doc(db, "community_reports", reportId), docData);
    recordFirestoreWrite("community_reports", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      "community_reports",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }

  return docData;
}

export async function fetchCommunityReports(): Promise<CommunityReportDoc[]> {
  if (!db || isMockFirebase) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "community_reports"), orderBy("updatedAt", "desc"), limit(50))
    );
    recordFirestoreRead("community_reports", snap.size || 1);
    recordFirestoreSuccess();
    return snap.docs.map((d) => d.data() as CommunityReportDoc);
  } catch (err: any) {
    recordFirestoreError(
      "community_reports",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}

export async function resolveCommunityReport(
  reportId: string,
  action: "dismiss" | "delete_post",
  postId?: string
): Promise<void> {
  if (!db || isMockFirebase) return;
  const safeReportId = sanitizeId(reportId);
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, "community_reports", safeReportId), {
    status: action === "delete_post" ? "post_deleted" : "dismissed",
    updatedAt: nowIso,
  });
  if (action === "delete_post" && postId) {
    batch.delete(doc(db, "community_posts", sanitizeId(postId)));
  }
  try {
    await batch.commit();
    recordFirestoreWrite("community_reports", 1);
    if (action === "delete_post" && postId) {
      recordFirestoreWrite("community_posts", 1);
    }
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      "community_reports",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}
