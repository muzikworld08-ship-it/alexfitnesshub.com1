import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import {
  fetchWorkoutFeedbackReviews,
  markFeedbackReviewDone,
  type WorkoutFeedbackReviewIndex,
} from "../../services/workoutFeedbackService";

export default function AdminJointPainReviewsCard() {
  const [items, setItems] = useState<WorkoutFeedbackReviewIndex[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoad = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchWorkoutFeedbackReviews();
      setItems(list);
      setLoaded(true);
    } catch (err: any) {
      setError(err?.message || "Could not load joint-pain feedback flags.");
    } finally {
      setLoading(false);
    }
  };

  const handleResolve = async (feedbackId: string) => {
    try {
      await markFeedbackReviewDone(feedbackId);
      setItems((prev) =>
        prev.map((it) =>
          it.feedbackId === feedbackId ? { ...it, status: "reviewed" } : it
        )
      );
    } catch (err: any) {
      setError(err?.message || "Could not mark item reviewed.");
    }
  };

  const pendingCount = items.filter((i) => i.status === "pending_review").length;

  return (
    <div className="rounded-2xl border border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <h4 className="text-xs font-black uppercase tracking-wide text-[#171717] dark:text-white">
              Joint-Pain Feedback Flags {loaded ? `(${pendingCount} pending)` : ""}
            </h4>
            <p className="text-[11px] text-[#525252] dark:text-neutral-400">
              Members who report mild, moderate, or sharp joint pain after a workout appear here for coach follow-up.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLoad()}
          disabled={loading}
          className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{loaded ? "Refresh" : "Load Flags"}</span>
        </button>
      </div>

      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}

      {loaded && items.length === 0 && (
        <p className="text-xs text-[#525252] dark:text-neutral-400">
          No joint-pain feedback reports found.
        </p>
      )}

      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.feedbackId}
              className="rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-3 flex flex-wrap items-start justify-between gap-2"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-black text-[#171717] dark:text-white">
                  {item.userName || item.userEmail || item.userId} · {item.workoutTitle}
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                  Pain: {item.jointPain}
                  {item.joints?.length ? ` (${item.joints.join(", ")})` : ""}
                </div>
                {item.note && (
                  <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                    “{item.note}”
                  </p>
                )}
              </div>

              {item.status === "pending_review" ? (
                <button
                  type="button"
                  onClick={() => void handleResolve(item.feedbackId)}
                  className="min-h-[32px] px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark Reviewed</span>
                </button>
              ) : (
                <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase shrink-0">
                  Reviewed
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
