import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import {
  fetchCommunityReports,
  REPORT_REASON_OPTIONS,
  resolveCommunityReport,
  type CommunityReportDoc,
} from "../../services/communityModerationService";

const REASON_LABELS: Record<string, string> = Object.fromEntries(
  REPORT_REASON_OPTIONS.map((o) => [o.value, o.label])
);

export default function AdminModerationPanel() {
  const [reports, setReports] = useState<CommunityReportDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadReports = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const list = await fetchCommunityReports();
      setReports(list);
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Could not load community reports." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, []);

  const handleAction = async (report: CommunityReportDoc, action: "dismiss" | "delete_post") => {
    setNotice(null);
    try {
      await resolveCommunityReport(report.reportId, action, report.postId);
      setReports((prev) =>
        prev.map((r) =>
          r.reportId === report.reportId
            ? {
                ...r,
                status: action === "delete_post" ? "post_deleted" : "dismissed",
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      );
      setConfirmDeleteId(null);
      setNotice({
        type: "ok",
        text:
          action === "delete_post"
            ? "Post deleted and report marked resolved."
            : "Report dismissed.",
      });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Moderation action failed." });
    }
  };

  const visible = filter === "open" ? reports.filter((r) => r.status === "open") : reports;
  const openCount = reports.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-5">
      <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
                Community Moderation List
              </h3>
              <p className="text-xs text-[#525252] dark:text-neutral-400 mt-0.5">
                Review reported community posts, dismiss false flags, or remove abusive content. ({openCount} open)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("open")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
              filter === "open"
                ? "bg-[#E10600] text-white"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
            }`}
          >
            Open ({openCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
              filter === "all"
                ? "bg-[#171717] dark:bg-white text-white dark:text-black"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
            }`}
          >
            All ({reports.length})
          </button>
        </div>

        {notice && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-bold border ${
              notice.type === "ok"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300"
            }`}
          >
            {notice.text}
          </div>
        )}

        {visible.length === 0 ? (
          <div className="py-10 text-center text-xs font-bold text-[#525252] dark:text-neutral-400 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
            {loading ? "Loading reports..." : filter === "open" ? "No open community reports right now." : "No reports found."}
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((report) => (
              <div
                key={report.reportId}
                className="rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-black uppercase">
                        <AlertTriangle className="w-3 h-3" />
                        {REASON_LABELS[report.reason] || report.reason}
                      </span>
                      <span className="text-[10px] font-mono text-[#737373] dark:text-neutral-400">
                        Post ID: {report.postId}
                      </span>
                    </div>
                    <p className="text-xs text-[#171717] dark:text-white italic mt-1">
                      “{report.postSnippet || "(No snippet)"}”
                    </p>
                    {report.note && (
                      <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                        Reporter note: {report.note}
                      </p>
                    )}
                    <p className="text-[10px] text-[#737373] dark:text-neutral-500">
                      Reported by {report.reporterName || report.reporterId} ·{" "}
                      {new Date(report.createdAt).toLocaleString()}
                    </p>
                  </div>

                  {report.status === "open" ? (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleAction(report, "dismiss")}
                        className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[11px] font-bold text-[#171717] dark:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Dismiss
                      </button>

                      {confirmDeleteId === report.reportId ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleAction(report, "delete_post")}
                            className="min-h-[34px] px-3 rounded-xl bg-rose-600 text-white text-[11px] font-black uppercase cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[11px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(report.reportId)}
                          className="min-h-[34px] px-3 rounded-xl bg-[#E10600] text-white text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Post
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase shrink-0">
                      {report.status === "post_deleted" ? "Post Deleted" : "Dismissed"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
