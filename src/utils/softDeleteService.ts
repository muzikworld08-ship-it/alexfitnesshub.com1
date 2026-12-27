import { doc, getDoc, deleteDoc, setDoc } from "firebase/firestore";
import { db, waitForVerifiedFirebaseUid } from "../lib/firebase";

export interface SoftDeletedRecord {
  id: string;
  originalCollection: string;
  originalDocId: string;
  title: string;
  snapshot: Record<string, any>;
  deletedBy: string;
  deletedByUid: string;
  deletedAt: string;
  restored?: boolean;
  restoredAt?: string;
}

/**
 * Soft-deletes a Firestore document by archiving its full snapshot into `deleted_items`
 * BEFORE removing it from the original collection. Always fails safely if archive write fails.
 */
export async function softDeleteFirestoreDocument(params: {
  collectionName: string;
  docId: string;
  title?: string;
  deletedByEmail?: string;
  alsoDeleteMirrorCollection?: string;
}): Promise<{ ok: boolean; archiveId?: string; error?: string }> {
  if (!db) {
    return { ok: false, error: "Cloud Firestore is unavailable." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 3000);
  if (!verifiedUid) {
    return { ok: false, error: "Active admin sign-in is required to delete items." };
  }

  const targetRef = doc(db, params.collectionName, params.docId);
  let snap;
  try {
    snap = await getDoc(targetRef);
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed reading document before delete." };
  }

  if (!snap.exists()) {
    return { ok: false, error: "Document does not exist or was already deleted." };
  }

  const data = snap.data() as Record<string, any>;
  const nowIso = new Date().toISOString();
  const archiveId = `${params.collectionName}__${params.docId}__${Date.now()}`;
  const archiveRecord: SoftDeletedRecord = {
    id: archiveId,
    originalCollection: params.collectionName,
    originalDocId: params.docId,
    title: String(params.title || data?.title || data?.name || params.docId).slice(0, 140),
    snapshot: data,
    deletedBy: params.deletedByEmail || "admin",
    deletedByUid: verifiedUid,
    deletedAt: nowIso,
    restored: false,
  };

  try {
    // Archive FIRST so zero data can ever be lost
    await setDoc(doc(db, "deleted_items", archiveId), archiveRecord, { merge: true });
    await deleteDoc(targetRef);
    if (params.alsoDeleteMirrorCollection) {
      await deleteDoc(doc(db, params.alsoDeleteMirrorCollection, params.docId)).catch(() => {});
    }
    return { ok: true, archiveId };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Delete failed while archiving snapshot." };
  }
}

/**
 * Restores a soft-deleted record from `deleted_items` back into its original collection
 * using merge: true so no newer fields are overwritten.
 */
export async function restoreSoftDeletedDocument(
  record: SoftDeletedRecord,
  alsoRestoreMirrorCollection?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!db) {
    return { ok: false, error: "Cloud Firestore is unavailable." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 3000);
  if (!verifiedUid) {
    return { ok: false, error: "Active admin sign-in is required to restore items." };
  }

  const nowIso = new Date().toISOString();
  try {
    await setDoc(
      doc(db, record.originalCollection, record.originalDocId),
      {
        ...record.snapshot,
        isDeleted: false,
        deleted: false,
        restoredAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    if (alsoRestoreMirrorCollection) {
      await setDoc(
        doc(db, alsoRestoreMirrorCollection, record.originalDocId),
        {
          ...record.snapshot,
          isDeleted: false,
          deleted: false,
          restoredAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      ).catch(() => {});
    }

    await setDoc(
      doc(db, "deleted_items", record.id),
      { restored: true, restoredAt: nowIso },
      { merge: true }
    );

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Could not restore deleted item." };
  }
}
