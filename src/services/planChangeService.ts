import { doc, getDocs, limit, orderBy, query, setDoc, collection } from "firebase/firestore";
import { db, isMockFirebase } from "../lib/firebase";

export interface PlanChangeNoticeRecord {
  id: string;
  userId: string;
  title: string;
  whatChanged: string;
  why: string;
  source: "coach_ai" | "exercise_swap" | "program_builder" | "injury_adjustment" | "manual";
  createdAt: string;
}

const STORAGE_PREFIX = "afh_plan_changes_v1_";
const EVENT_NAME = "afh:plan-change-updated";

function safeKey(uid?: string): string {
  const clean = String(uid || "guest").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return `${STORAGE_PREFIX}${clean || "guest"}`;
}

export function loadLocalPlanChanges(uid?: string): PlanChangeNoticeRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(safeKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getLatestPlanChange(uid?: string): PlanChangeNoticeRecord | null {
  const list = loadLocalPlanChanges(uid);
  return list.length > 0 ? list[0] : null;
}

/**
 * Records a coach message explaining what changed in a training plan and why.
 * Stores immediately in localStorage, emits an in-app event, and syncs to Firestore when signed in.
 */
export async function recordPlanChangeNotice(params: {
  userId?: string;
  title?: string;
  whatChanged: string;
  why: string;
  source?: PlanChangeNoticeRecord["source"];
}): Promise<PlanChangeNoticeRecord> {
  const uid = String(params.userId || "guest").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "guest";
  const nowIso = new Date().toISOString();
  const id = `pc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const record: PlanChangeNoticeRecord = {
    id,
    userId: uid,
    title: String(params.title || "Plan Updated by Coach").trim().slice(0, 80),
    whatChanged: String(params.whatChanged || "").trim().slice(0, 260),
    why: String(params.why || "").trim().slice(0, 260),
    source: params.source || "coach_ai",
    createdAt: nowIso,
  };

  if (typeof window !== "undefined") {
    const current = loadLocalPlanChanges(uid);
    const next = [record, ...current].slice(0, 20);
    try {
      window.localStorage.setItem(safeKey(uid), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { uid, record } }));
    } catch {
      // Ignore storage quota errors
    }
  }

  if (params.userId && db && !isMockFirebase) {
    try {
      await setDoc(doc(db, "users", uid, "planChanges", id), record);
    } catch {
      // Non-blocking cloud sync
    }
  }

  return record;
}

export async function fetchLatestPlanChangeRemote(uid?: string): Promise<PlanChangeNoticeRecord | null> {
  const local = getLatestPlanChange(uid);
  if (!uid || !db || isMockFirebase) return local;
  const safeUid = String(uid).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  try {
    const snap = await getDocs(
      query(collection(db, "users", safeUid, "planChanges"), orderBy("createdAt", "desc"), limit(5))
    );
    if (!snap.empty) {
      const items = snap.docs.map((d) => d.data() as PlanChangeNoticeRecord);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(safeKey(safeUid), JSON.stringify(items));
        } catch {}
      }
      return items[0];
    }
  } catch {
    // Fallback to local
  }
  return local;
}

export function subscribePlanChanges(cb: (record: PlanChangeNoticeRecord | null) => void, uid?: string): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<{ uid?: string; record?: PlanChangeNoticeRecord }>).detail;
    if (!uid || !detail?.uid || detail.uid === uid) {
      cb(detail?.record || getLatestPlanChange(uid));
    }
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

export function dismissPlanChangeNotice(uid: string | undefined, changeId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`afh_plan_change_dismissed_${safeKey(uid)}`, changeId);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { uid, record: null } }));
  } catch {}
}

export function isPlanChangeDismissed(uid: string | undefined, changeId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(`afh_plan_change_dismissed_${safeKey(uid)}`) === changeId;
  } catch {
    return false;
  }
}
