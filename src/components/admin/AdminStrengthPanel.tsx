import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { addDaysToLocalDateKey, getLocalDateKey } from "../../utils/timezone";
import {
  adminApproveRecord,
  adminRejectRecord,
  adminSoftDeleteRecord,
  closeCompetitionAndAward,
  createOrUpdateCompetition,
  listAllAchievementsForAdmin,
  listAllRecordsForAdmin,
  listCompetitions,
  listStrengthExercises,
  listVerificationLogs,
  loadStrengthSettings,
  revokeAchievement,
  saveStrengthExercise,
  saveStrengthSettings,
  seedStrengthExercisesToFirestore,
} from "../../services/strengthService";
import type {
  FitnessCompetition,
  StrengthAchievement,
  StrengthExercise,
  StrengthRecord,
  StrengthSettings,
  StrengthVerificationLogEntry,
} from "../../types/strength";
import { InlineToast } from "../ui/InteractivePrimitives";

type AdminStrengthTab = "queue" | "exercises" | "competitions" | "achievements" | "records" | "stats" | "log";

export default function AdminStrengthPanel() {
  const { user } = useApp();
  const [subTab, setSubTab] = useState<AdminStrengthTab>("queue");
  const [records, setRecords] = useState<StrengthRecord[]>([]);
  const [exercises, setExercises] = useState<StrengthExercise[]>([]);
  const [competitions, setCompetitions] = useState<FitnessCompetition[]>([]);
  const [achievements, setAchievements] = useState<StrengthAchievement[]>([]);
  const [logs, setLogs] = useState<StrengthVerificationLogEntry[]>([]);
  const [settings, setSettings] = useState<StrengthSettings>({
    requireEvidenceAboveKg: 100,
    requireEvidenceAboveReps: 30,
    dailySubmissionLimit: 5,
  });
  const [reasonDraft, setReasonDraft] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Create competition form
  const [compTitle, setCompTitle] = useState("");
  const [compExId, setCompExId] = useState("ex_bench_press");
  const [compRules, setCompRules] = useState("Full range of motion with video proof.");
  const [compStart, setCompStart] = useState(() => getLocalDateKey(Date.now()));
  const [compEnd, setCompEnd] = useState(() =>
    addDaysToLocalDateKey(getLocalDateKey(Date.now()), 30)
  );

  const reloadAll = async () => {
    const [r, ex, c, a, l, s] = await Promise.all([
      listAllRecordsForAdmin("all"),
      listStrengthExercises(true),
      listCompetitions(),
      listAllAchievementsForAdmin(),
      listVerificationLogs(),
      loadStrengthSettings(),
    ]);
    setRecords(r);
    setExercises(ex);
    setCompetitions(c);
    setAchievements(a);
    setLogs(l);
    setSettings(s);
  };

  useEffect(() => {
    void reloadAll();
  }, []);

  const pendingQueue = useMemo(
    () => records.filter((r) => r.verificationStatus === "pending"),
    [records]
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(
      (r) =>
        !q ||
        r.username.toLowerCase().includes(q) ||
        r.exerciseName.toLowerCase().includes(q) ||
        r.verificationStatus.toLowerCase().includes(q)
    );
  }, [records, search]);

  const stats = useMemo(
    () => ({
      pending: records.filter((r) => r.verificationStatus === "pending").length,
      verified: records.filter((r) => r.verificationStatus === "verified").length,
      rejected: records.filter((r) => r.verificationStatus === "rejected").length,
      activeComps: competitions.filter((c) => c.status === "active").length,
      athletes: new Set(records.filter((r) => r.verificationStatus === "verified").map((r) => r.userId)).size,
    }),
    [records, competitions]
  );

  const handleCreateComp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTitle.trim()) return;
    const ex = exercises.find((x) => x.id === compExId) || exercises[0];
    if (!ex) return;
    await createOrUpdateCompetition({
      title: compTitle.trim(),
      description: `${ex.name} verified community competition.`,
      exerciseId: ex.id,
      exerciseName: ex.name,
      category: ex.category,
      metric: ex.metric,
      rules: compRules.trim(),
      startDate: compStart,
      endDate: compEnd,
      status: "active",
      createdBy: user?.uid,
    });
    setCompTitle("");
    setToast("Competition created");
    await reloadAll();
  };

  return (
    <div className="space-y-4 text-[var(--fg)]">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "queue", label: `Review Queue (${pendingQueue.length})` },
            { id: "exercises", label: "Exercises" },
            { id: "competitions", label: "Competitions" },
            { id: "achievements", label: "Achievements" },
            { id: "records", label: "Records" },
            { id: "stats", label: "Stats" },
            { id: "log", label: "Audit Log" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
              subTab === t.id
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Review Queue */}
      {subTab === "queue" && (
        <div className="space-y-3">
          {pendingQueue.length === 0 ? (
            <p className="text-xs text-[var(--fg-muted)]">Review queue is empty.</p>
          ) : (
            pendingQueue.map((r) => (
              <div key={r.id} className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5">
                <div className="flex justify-between gap-2">
                  <div>
                    <p className="text-sm font-black">{r.exerciseName} — {r.displayValue}</p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      @{r.username} · {r.dateKey}
                      {r.flaggedImplausible ? " · Flagged implausible" : ""}
                    </p>
                  </div>
                </div>
                {r.evidenceUrl && (
                  r.evidenceType === "video" ? (
                    <video src={r.evidenceUrl} controls className="w-full max-h-60 rounded-xl bg-black" />
                  ) : (
                    <img src={r.evidenceUrl} alt="Evidence" className="w-full max-h-60 object-contain rounded-xl bg-black" />
                  )
                )}
                <input
                  value={reasonDraft[r.id] || ""}
                  onChange={(e) => setReasonDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  placeholder="Optional rejection reason"
                  className="w-full h-9 px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.uid) return;
                      void adminApproveRecord(r, user.uid, user.email).then(() => {
                        setToast("Record approved & leaderboard updated");
                        void reloadAll();
                      });
                    }}
                    className="flex-1 h-9 rounded-lg bg-[var(--success)] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.uid) return;
                      void adminRejectRecord(r, reasonDraft[r.id] || "", user.uid, user.email).then(() => {
                        setToast("Record rejected");
                        void reloadAll();
                      });
                    }}
                    className="flex-1 h-9 rounded-lg bg-[var(--danger)] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Exercises */}
      {subTab === "exercises" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void seedStrengthExercisesToFirestore().then((n) => {
                  setToast(`Seeded ${n} exercises`);
                  void reloadAll();
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer"
            >
              Seed Default Catalog
            </button>
            <button
              type="button"
              onClick={() =>
                void saveStrengthSettings(settings).then(() => setToast("Thresholds saved"))
              }
              className="px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold cursor-pointer"
            >
              Save Thresholds
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label>
              <span>Kg Threshold</span>
              <input
                type="number"
                value={settings.requireEvidenceAboveKg}
                onChange={(e) => setSettings((s) => ({ ...s, requireEvidenceAboveKg: Number(e.target.value) || 0 }))}
                className="mt-1 w-full h-9 px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
              />
            </label>
            <label>
              <span>Reps Threshold</span>
              <input
                type="number"
                value={settings.requireEvidenceAboveReps}
                onChange={(e) => setSettings((s) => ({ ...s, requireEvidenceAboveReps: Number(e.target.value) || 0 }))}
                className="mt-1 w-full h-9 px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
              />
            </label>
            <label>
              <span>Daily Limit</span>
              <input
                type="number"
                value={settings.dailySubmissionLimit}
                onChange={(e) => setSettings((s) => ({ ...s, dailySubmissionLimit: Number(e.target.value) || 5 }))}
                className="mt-1 w-full h-9 px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
              />
            </label>
          </div>
          <div className="space-y-1.5">
            {exercises.map((ex) => (
              <div key={ex.id} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold">{ex.name}</p>
                  <p className="text-[var(--fg-muted)]">{ex.category} · {ex.metric}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void saveStrengthExercise({ ...ex, enabled: !ex.enabled }).then(() => reloadAll())
                  }
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    ex.enabled ? "bg-[var(--success)]/15 text-[var(--success)]" : "bg-[var(--surface-2)] text-[var(--fg-muted)]"
                  }`}
                >
                  {ex.enabled ? "Enabled" : "Disabled"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Competitions */}
      {subTab === "competitions" && (
        <div className="space-y-4">
          <form onSubmit={handleCreateComp} className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5 text-xs">
            <h4 className="font-black uppercase flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Create Competition</h4>
            <input
              value={compTitle}
              onChange={(e) => setCompTitle(e.target.value)}
              placeholder="Competition title"
              className="w-full h-9 px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
            />
            <select
              value={compExId}
              onChange={(e) => setCompExId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
            >
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={compStart} onChange={(e) => setCompStart(e.target.value)} className="h-9 px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]" />
              <input type="date" value={compEnd} onChange={(e) => setCompEnd(e.target.value)} className="h-9 px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]" />
            </div>
            <input
              value={compRules}
              onChange={(e) => setCompRules(e.target.value)}
              placeholder="Rules"
              className="w-full h-9 px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
            />
            <button type="submit" className="h-9 px-4 rounded-lg bg-[#E10600] text-white font-bold cursor-pointer">
              Launch Competition
            </button>
          </form>

          <div className="space-y-2">
            {competitions.map((c) => (
              <div key={c.id} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold">{c.title}</p>
                  <p className="text-[var(--fg-muted)]">{c.status} · {c.startDate} to {c.endDate}</p>
                </div>
                {c.status !== "closed" && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.uid) return;
                      void closeCompetitionAndAward(c, user.uid, user.email).then(() => {
                        setToast("Competition closed & winners awarded");
                        void reloadAll();
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-black font-bold cursor-pointer"
                  >
                    Close &amp; Award
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Achievements */}
      {subTab === "achievements" && (
        <div className="space-y-2 text-xs">
          {achievements.map((a) => (
            <div key={a.id} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold">{a.badgeTitle} — @{a.username}</p>
                <p className="text-[var(--fg-muted)]">{a.description} {a.revoked ? "(Revoked)" : ""}</p>
              </div>
              {!a.revoked && (
                <button
                  type="button"
                  onClick={() => {
                    if (!user?.uid) return;
                    void revokeAchievement(a.id, user.uid, a.userId).then(() => {
                      setToast("Badge revoked");
                      void reloadAll();
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--danger)]/15 text-[var(--danger)] font-bold cursor-pointer"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Records Search & Soft Delete */}
      {subTab === "records" && (
        <div className="space-y-2.5 text-xs">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by athlete, exercise, or status..."
            className="w-full h-9 px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]"
          />
          {filteredRecords.map((r) => (
            <div key={r.id} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold">{r.exerciseName} ({r.displayValue}) — @{r.username}</p>
                <p className="text-[var(--fg-muted)]">{r.verificationStatus} · {r.dateKey}</p>
              </div>
              {r.verificationStatus !== "deleted" && (
                <button
                  type="button"
                  aria-label="Soft delete record"
                  onClick={() => {
                    if (!user?.uid) return;
                    void adminSoftDeleteRecord(r, "Admin moderation", user.uid, user.email).then(() => {
                      setToast("Record soft-deleted");
                      void reloadAll();
                    });
                  }}
                  className="p-2 rounded-lg text-[var(--danger)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Stats */}
      {subTab === "stats" && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
          {[
            { label: "Pending", val: stats.pending },
            { label: "Verified", val: stats.verified },
            { label: "Rejected", val: stats.rejected },
            { label: "Active Comps", val: stats.activeComps },
            { label: "Ranked Athletes", val: stats.athletes },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3">
              <p className="text-xl font-black text-[#E10600]">{item.val}</p>
              <p className="text-[11px] text-[var(--fg-muted)]">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Audit Log */}
      {subTab === "log" && (
        <div className="space-y-1.5 text-xs">
          {logs.map((l) => (
            <div key={l.id} className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
              <div className="min-w-0">
                <p className="font-bold">{l.action} · {l.recordId}</p>
                <p className="text-[var(--fg-muted)] truncate">{l.actorEmail || l.actorUid} · {l.createdAt.slice(0, 16)}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
