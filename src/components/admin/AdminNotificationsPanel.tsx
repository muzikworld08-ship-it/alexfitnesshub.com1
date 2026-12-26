import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2, Loader2, Plus, RefreshCw, Send, Trash2, AlertTriangle } from "lucide-react";
import { fetchWithFirebaseAuth } from "../../lib/firebase";

interface StatusInfo {
  adminSdkConfigured: boolean;
  cronSecretConfigured: boolean;
  vapidConfigured: boolean;
  databaseId: string | null;
  note?: string;
}

interface HistoryRow {
  id: string;
  title: string;
  body: string;
  category: string;
  status: string;
  delivered: number;
  failed: number;
  createdAt: string | null;
}

interface TemplateRow {
  id: string;
  category:
    | "workout"
    | "hydration"
    | "nutrition"
    | "motivation"
    | "dailyHabit"
    | "challenge"
    | "progress"
    | "cardio"
    | "announcements";
  title: string;
  body: string;
  url: string;
  premiumOnly?: boolean;
}

export default function AdminNotificationsPanel() {
  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [usingDefaults, setUsingDefaults] = useState(true);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"ok" | "err">("ok");

  const [testingSelf, setTestingSelf] = useState(false);
  const [sendingAnn, setSendingAnn] = useState(false);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annUrl, setAnnUrl] = useState("/home");
  const [annAudience, setAnnAudience] = useState<"all" | "free" | "premium" | "selected">("all");
  const [annTargetUserIds, setAnnTargetUserIds] = useState("");
  const [annSchedule, setAnnSchedule] = useState("");

  const [tplCategory, setTplCategory] = useState<TemplateRow["category"]>("workout");
  const [tplTitle, setTplTitle] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [tplUrl, setTplUrl] = useState("/free-workout");
  const [tplPremium, setTplPremium] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, hRes, tRes] = await Promise.all([
        fetchWithFirebaseAuth("/api/admin/notifications/status"),
        fetchWithFirebaseAuth("/api/admin/notifications/history"),
        fetchWithFirebaseAuth("/api/admin/notifications/templates")
      ]);
      const [sJson, hJson, tJson] = await Promise.all([
        sRes.json().catch(() => null),
        hRes.json().catch(() => null),
        tRes.json().catch(() => null)
      ]);
      if (sJson?.ok) setStatus(sJson);
      if (hJson?.ok && Array.isArray(hJson.items)) setHistory(hJson.items);
      if (tJson?.ok && Array.isArray(tJson.items)) {
        setTemplates(tJson.items);
        setUsingDefaults(Boolean(tJson.usingDefaults));
      }
    } catch {
      setNoticeTone("err");
      setNotice("Could not load notification admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleTestSelf = async () => {
    setTestingSelf(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/test-self", {
        method: "POST",
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice(`Test sent: ${data.delivered || 0} delivered, ${data.failed || 0} failed.`);
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Test push failed.");
      }
    } catch {
      setNoticeTone("err");
      setNotice("Network error sending test push.");
    } finally {
      setTestingSelf(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSendingAnn(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/announce", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle.trim(),
          body: annBody.trim(),
          url: annUrl.trim() || "/home",
          audience: annAudience,
          targetUserIds:
            annAudience === "selected"
              ? annTargetUserIds
                  .split(/[\s,;]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined,
          scheduledFor: annSchedule || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice(
          data.status === "scheduled"
            ? "Announcement scheduled."
            : `Announcement sent: ${data.delivered || 0} delivered, ${data.failed || 0} failed.`
        );
        setAnnTitle("");
        setAnnBody("");
        setAnnSchedule("");
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Could not send announcement.");
      }
    } catch {
      setNoticeTone("err");
      setNotice("Network error sending announcement.");
    } finally {
      setSendingAnn(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return;
    setSavingTpl(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/templates", {
        method: "POST",
        body: JSON.stringify({
          category: tplCategory,
          title: tplTitle.trim(),
          body: tplBody.trim(),
          url: tplUrl.trim() || "/home",
          premiumOnly: tplPremium
        })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice("Template saved.");
        setTplTitle("");
        setTplBody("");
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Could not save template.");
      }
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (usingDefaults) return;
    try {
      const res = await fetchWithFirebaseAuth(`/api/admin/notifications/templates/${encodeURIComponent(id)}`, {
        method: "DELETE"
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== id));
      }
    } catch {}
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#E53935]/15 text-[#E53935] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white">
                Notifications
              </h2>
              <p className="text-xs text-[#525252] dark:text-neutral-400">
                Daily push reminders, announcements, delivery history, and message templates.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleTestSelf()}
              disabled={testingSelf}
              className="min-h-[40px] px-4 rounded-xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              {testingSelf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Send test to me</span>
            </button>
          </div>
        </div>

        {status && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className={`p-3 rounded-2xl border flex items-center gap-2 ${status.adminSdkConfigured ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"}`}>
              {status.adminSdkConfigured ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span className="font-bold">Admin SDK: {status.adminSdkConfigured ? "Configured" : "Missing env"}</span>
            </div>
            <div className={`p-3 rounded-2xl border flex items-center gap-2 ${status.cronSecretConfigured ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300"}`}>
              {status.cronSecretConfigured ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span className="font-bold">Cron Secret: {status.cronSecretConfigured ? "Configured" : "Missing env"}</span>
            </div>
            <div className="p-3 rounded-2xl border bg-neutral-100 dark:bg-white/[0.04] border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 font-bold truncate">
              DB: {status.databaseId || "Client config"}
            </div>
          </div>
        )}

        {notice && (
          <div className={`p-3 rounded-xl text-xs font-semibold border ${noticeTone === "ok" ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 border-red-500/30 text-[#E53935] dark:text-red-300"}`}>
            {notice}
          </div>
        )}
      </div>

      {/* Send Announcement */}
      <form
        onSubmit={handleSendAnnouncement}
        className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Send Announcement
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Title (e.g. Weekend Challenge)"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            required
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
          <input
            type="text"
            placeholder="Link path (e.g. /home or /cardio)"
            value={annUrl}
            onChange={(e) => setAnnUrl(e.target.value)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
        </div>
        <textarea
          placeholder="Short message body..."
          value={annBody}
          onChange={(e) => setAnnBody(e.target.value)}
          required
          rows={2}
          className="w-full p-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <select
            value={annAudience}
            onChange={(e) => setAnnAudience(e.target.value as "all" | "free" | "premium" | "selected")}
            className="min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          >
            <option value="all">Audience: All opted-in</option>
            <option value="free">Audience: Free users</option>
            <option value="premium">Audience: Premium users</option>
            <option value="selected">Audience: Selected user IDs</option>
          </select>
          <input
            type="datetime-local"
            value={annSchedule}
            onChange={(e) => setAnnSchedule(e.target.value)}
            aria-label="Optional schedule time"
            className="min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
          <button
            type="submit"
            disabled={sendingAnn}
            className="min-h-[42px] px-4 rounded-xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            {sendingAnn ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{annSchedule ? "Schedule" : "Send now"}</span>
          </button>
        </div>
        {annAudience === "selected" && (
          <input
            type="text"
            placeholder="Target user IDs (comma-separated UIDs)"
            value={annTargetUserIds}
            onChange={(e) => setAnnTargetUserIds(e.target.value)}
            required
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
        )}
      </form>

      {/* Delivery History */}
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-3">
        <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Recent Delivery History
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#525252] dark:text-neutral-400">No push notifications recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#525252] dark:text-neutral-400 border-b border-[#E5E5E5] dark:border-neutral-800">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Delivered</th>
                  <th className="py-2">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                {history.slice(0, 25).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#171717] dark:text-white max-w-[200px] truncate">{row.title}</td>
                    <td className="py-2.5 pr-3 text-[#525252] dark:text-neutral-300 capitalize">{row.category}</td>
                    <td className="py-2.5 pr-3 capitalize">{row.status}</td>
                    <td className="py-2.5 pr-3 text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{row.delivered}</td>
                    <td className="py-2.5 text-[#E53935] font-bold tabular-nums">{row.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Templates CRUD */}
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Message Templates ({templates.length})
          </h3>
          {usingDefaults && (
            <span className="text-xs text-[#525252] dark:text-neutral-400">Built-in defaults</span>
          )}
        </div>

        <form onSubmit={handleSaveTemplate} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-3 border-b border-[#E5E5E5] dark:border-neutral-800">
          <select
            value={tplCategory}
            onChange={(e) => setTplCategory(e.target.value as TemplateRow["category"])}
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          >
            <option value="workout">Workout</option>
            <option value="nutrition">Meal / Nutrition</option>
            <option value="hydration">Water / Hydration</option>
            <option value="cardio">Cardio</option>
            <option value="dailyHabit">Daily Habit</option>
            <option value="challenge">Challenge</option>
            <option value="progress">Progress</option>
            <option value="motivation">Motivation (legacy)</option>
            <option value="announcements">Announcements</option>
          </select>
          <input
            type="text"
            placeholder="Target path (e.g. /free-workout)"
            value={tplUrl}
            onChange={(e) => setTplUrl(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <input
            type="text"
            placeholder="Template title"
            value={tplTitle}
            onChange={(e) => setTplTitle(e.target.value)}
            required
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <input
            type="text"
            placeholder="Template body"
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
            required
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200">
            <input type="checkbox" checked={tplPremium} onChange={(e) => setTplPremium(e.target.checked)} />
            <span>Premium members only</span>
          </label>
          <button
            type="submit"
            disabled={savingTpl}
            className="min-h-[40px] px-4 rounded-xl bg-[#171717] dark:bg-white text-white dark:text-black text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Template</span>
          </button>
        </form>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-neutral-800 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#171717] dark:text-white truncate">
                  <span className="uppercase text-[10px] text-[#E53935] mr-1.5">{tpl.category}</span>
                  {tpl.title}
                </p>
                <p className="text-xs text-[#525252] dark:text-neutral-300 mt-0.5">{tpl.body}</p>
              </div>
              {!usingDefaults && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate(tpl.id)}
                  aria-label="Delete template"
                  className="p-1.5 text-[var(--text-muted)] dark:text-neutral-400 hover:text-[#E53935] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
