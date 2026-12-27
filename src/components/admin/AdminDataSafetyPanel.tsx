import React, { useEffect, useState } from "react";
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import {
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { db } from "../../lib/firebase";
import {
  restoreSoftDeletedDocument,
  type SoftDeletedRecord,
} from "../../utils/softDeleteService";

export default function AdminDataSafetyPanel() {
  const [items, setItems] = useState<SoftDeletedRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmPermanentId, setConfirmPermanentId] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    if (!db) {
      setError("Cloud Firestore is unavailable.");
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, "deleted_items"),
      orderBy("deletedAt", "desc"),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: SoftDeletedRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as SoftDeletedRecord;
          if (!data.restored) {
            list.push({ ...data, id: d.id });
          }
        });
        setItems(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(err?.message || "Could not load deleted items archive.");
        setLoading(false);
      }
    );

    return () => unsub();
  }, []);

  const handleRestore = async (record: SoftDeletedRecord) => {
    setBusyId(record.id);
    setNotice(null);
    const mirror =
      record.originalCollection === "programs" ? "challenges" : undefined;
    const res = await restoreSoftDeletedDocument(record, mirror);
    if (res.ok) {
      setNotice({
        type: "success",
        text: `Restored "${record.title}" back to ${record.originalCollection}.`,
      });
    } else {
      setNotice({
        type: "error",
        text: res.error || "Failed to restore item.",
      });
    }
    setBusyId(null);
  };

  const handlePermanentDelete = async (record: SoftDeletedRecord) => {
    if (!db) return;
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      setNotice({ type: "error", text: 'Type "DELETE" to confirm permanent removal.' });
      return;
    }
    setBusyId(record.id);
    setNotice(null);
    try {
      await deleteDoc(doc(db, "deleted_items", record.id));
      setConfirmPermanentId(null);
      setConfirmText("");
      setNotice({
        type: "success",
        text: `Permanently removed archived snapshot "${record.title}".`,
      });
    } catch (err: any) {
      setNotice({
        type: "error",
        text: err?.message || "Could not permanently delete archived item.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Data Safety &amp; Recovery</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight mt-0.5">
              Deleted Items Archive &amp; Restore
            </h2>
            <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 max-w-2xl">
              Every admin delete saves a full backup snapshot here before removing the live record. Restore any accidentally deleted program, challenge, or item in one click.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white shrink-0">
            {items.length} recoverable
          </span>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              notice.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300"
                : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300"
            }`}
          >
            {notice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-[#737373] dark:text-neutral-400 py-8 text-center">
            Loading recovery archive from Cloud Firestore...
          </p>
        ) : items.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-dashed border-[#D4D4D4] dark:border-neutral-700 text-center">
            <ShieldCheck className="w-8 h-8 mx-auto text-emerald-500 mb-2" />
            <p className="text-sm font-bold text-[#171717] dark:text-white">
              Trash archive is empty
            </p>
            <p className="text-xs text-[#737373] dark:text-neutral-400 mt-1">
              Deleted challenges, programs, and workouts will appear here so you can restore them anytime.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const isConfirming = confirmPermanentId === item.id;
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[#171717] dark:text-white truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-0.5">
                      Collection: <span className="font-semibold">{item.originalCollection}</span> • ID: <span className="font-mono">{item.originalDocId}</span>
                    </p>
                    <p className="text-[11px] text-[#737373] dark:text-neutral-500 mt-0.5">
                      Deleted {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : ""} by {item.deletedBy || "admin"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleRestore(item)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </button>

                    {!isConfirming ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setConfirmPermanentId(item.id);
                          setConfirmText("");
                        }}
                        className="min-h-[38px] px-3 rounded-xl border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Purge</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={confirmText}
                          onChange={(e) => setConfirmText(e.target.value)}
                          placeholder='Type DELETE'
                          className="w-28 h-[38px] px-2.5 rounded-xl bg-white dark:bg-[#121216] border border-red-400 text-xs font-bold text-[#171717] dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handlePermanentDelete(item)}
                          className="min-h-[38px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmPermanentId(null);
                            setConfirmText("");
                          }}
                          className="min-h-[38px] px-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#555555] dark:text-neutral-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
