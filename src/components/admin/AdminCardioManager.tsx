import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  EyeOff,
  Footprints,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Timer,
  Trash2,
  Trophy,
  Users
} from "lucide-react";
import {
  adminModeratePublicCardioActivity,
  adminSaveCardioChallenge,
  AdminCardioPlatformSummary,
  deleteCardioProgramme,
  fetchAllCardioProgrammes,
  loadAdminCardioPlatformSummary,
  loadCardioChallenges,
  saveCardioProgramme
} from "../../services/cardioService";
import {
  CardioActivityType,
  CardioChallengeItem,
  CardioProgramme,
  CardioProgrammeExercise
} from "../../types/cardio";
import {
  CARDIO_ACTIVITY_LIST,
  formatDurationClock,
  formatPace,
  getActivityConfig
} from "../../utils/cardioAnalytics";

export default function AdminCardioManager() {
  const [summary, setSummary] = useState<AdminCardioPlatformSummary | null>(null);
  const [challenges, setChallenges] = useState<CardioChallengeItem[]>([]);
  const [programmes, setProgrammes] = useState<CardioProgramme[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New Challenge Form
  const [title, setTitle] = useState<string>("");
  const [desc, setDesc] = useState<string>("");
  const [activityType, setActivityType] = useState<CardioActivityType | "all">("running");
  const [targetKm, setTargetKm] = useState<string>("50");
  const [savingChallenge, setSavingChallenge] = useState<boolean>(false);

  // New Cardio Programme Form (Strict Empty Initial Policy: exercises: [], coverUrl: "")
  const [progTitle, setProgTitle] = useState<string>("");
  const [progDescription, setProgDescription] = useState<string>("");
  const [progCategory, setProgCategory] = useState<string>("Cardio Intervals");
  const [progDifficulty, setProgDifficulty] = useState<"Beginner" | "Intermediate" | "Advanced">("Intermediate");
  const [progPublished, setProgPublished] = useState<boolean>(true);
  const [progExercises, setProgExercises] = useState<CardioProgrammeExercise[]>([]);
  const [savingProgramme, setSavingProgramme] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sumRes, chRes, progRes] = await Promise.all([
        loadAdminCardioPlatformSummary(),
        loadCardioChallenges(),
        fetchAllCardioProgrammes()
      ]);
      setSummary(sumRes);
      setChallenges(chRes);
      setProgrammes(progRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingChallenge(true);
    try {
      const now = new Date();
      const end = new Date(now.getTime() + 30 * 86400000);
      const item: CardioChallengeItem = {
        id: `cchal_${Date.now()}`,
        title: title.trim(),
        description: desc.trim() || "Complete the distance target this month.",
        activityType,
        targetDistanceKm: Math.max(1, parseFloat(targetKm) || 50),
        startDate: now.toISOString(),
        endDate: end.toISOString(),
        status: "active",
        participantCount: 0,
        updatedAt: now.toISOString()
      };
      const ok = await adminSaveCardioChallenge(item);
      if (ok) {
        setChallenges((prev) => [item, ...prev]);
        setTitle("");
        setDesc("");
        flash("Cardio challenge published to athlete Community Arena.");
      } else {
        flash("Could not publish challenge. Check Firestore permissions.");
      }
    } finally {
      setSavingChallenge(false);
    }
  };

  const handleArchiveChallenge = async (ch: CardioChallengeItem) => {
    const nextStatus = ch.status === "active" ? "archived" : "active";
    const ok = await adminSaveCardioChallenge({
      ...ch,
      status: nextStatus,
      updatedAt: new Date().toISOString()
    });
    if (ok) {
      setChallenges((prev) => prev.filter((c) => c.id !== ch.id));
      flash(`Challenge "${ch.title}" ${nextStatus}.`);
    }
  };

  const handleModerateActivity = async (activityId: string, nextStatus: "active" | "moderated") => {
    const ok = await adminModeratePublicCardioActivity(activityId, nextStatus);
    if (ok) {
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              publicActivities: prev.publicActivities.map((a) =>
                a.id === activityId ? { ...a, moderationStatus: nextStatus } : a
              )
            }
          : prev
      );
      flash(
        nextStatus === "moderated"
          ? "Public cardio activity hidden from community feed."
          : "Public cardio activity restored to active."
      );
    }
  };

  const handleAddProgrammeExercise = () => {
    setProgExercises((prev) => [
      ...prev,
      {
        id: `drill_${Date.now()}_${prev.length}`,
        name: "",
        workSeconds: 40,
        restSeconds: 20,
        sets: 3,
      },
    ]);
  };

  const handleSaveNewProgramme = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = progTitle.trim();
    if (!cleanTitle) return;
    setSavingProgramme(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanedExercises = progExercises
        .filter((ex) => ex.name.trim().length > 0)
        .map((ex) => ({
          ...ex,
          name: ex.name.trim(),
          workSeconds: Math.max(5, Number(ex.workSeconds) || 40),
          restSeconds: Math.max(5, Number(ex.restSeconds) || 20),
          sets: Math.max(1, Number(ex.sets) || 1),
        }));
      const totalSeconds = cleanedExercises.reduce(
        (acc, ex) => acc + ((ex.workSeconds || 40) + (ex.restSeconds || 20)) * (ex.sets || 1),
        0
      );
      const newProg: CardioProgramme = {
        id: `cprog_${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 32)}_${Date.now()}`,
        title: cleanTitle,
        description: progDescription.trim(),
        category: progCategory.trim() || "Cardio Intervals",
        activityType: "cardio_intervals",
        difficulty: progDifficulty,
        durationMinutes: totalSeconds > 0 ? Math.max(1, Math.ceil(totalSeconds / 60)) : 20,
        coverUrl: "",
        exercises: cleanedExercises,
        published: progPublished,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const res = await saveCardioProgramme(newProg);
      if (res.ok) {
        setProgrammes((prev) => [newProg, ...prev]);
        setProgTitle("");
        setProgDescription("");
        setProgExercises([]);
        flash("Cardio programme saved to Firestore.");
      } else {
        flash(res.error || "Unable to save cardio programme.");
      }
    } finally {
      setSavingProgramme(false);
    }
  };

  const handleDeleteProgramme = async (id: string) => {
    const res = await deleteCardioProgramme(id);
    if (res.ok) {
      setProgrammes((prev) => prev.filter((p) => p.id !== id));
      flash("Cardio programme removed.");
    } else {
      flash(res.error || "Unable to remove cardio programme.");
    }
  };

  if (loading && !summary) {
    return (
      <div className="p-10 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 flex flex-col items-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#E53935]" />
        <span className="text-xs font-mono uppercase text-[#525252] dark:text-neutral-400">
          Loading Platform Cardio Telemetry...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
            <Footprints className="w-5 h-5 text-[#E53935]" />
            <span>Cardio &amp; GPS Platform Intelligence</span>
          </h2>
          <p className="text-xs text-[#525252] dark:text-neutral-400">
            Aggregated platform distance, session trends, challenge publishing &amp; public feed moderation (private routes isolated).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Stats</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Platform Aggregate Metrics */}
      {summary && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] font-mono font-bold uppercase text-[#525252] dark:text-neutral-400 block">
                Total Platform Sessions
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {summary.totalSessions}
              </span>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                {summary.weeklySessions} this week · {summary.monthlySessions} / 30d
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] font-mono font-bold uppercase text-[#525252] dark:text-neutral-400 block">
                Total Distance Logged
              </span>
              <span className="text-2xl font-black font-mono text-[#E53935] tabular-nums mt-1 block">
                {summary.totalDistanceKm.toLocaleString()} KM
              </span>
              <span className="text-[11px] font-mono text-[#525252] dark:text-neutral-400">
                {summary.weeklyDistanceKm} km (7d) · {summary.monthlyDistanceKm} km (30d)
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] font-mono font-bold uppercase text-[#525252] dark:text-neutral-400 flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-amber-500" /> Active Cardio Athletes
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {summary.activeAthletesCount}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] font-mono font-bold uppercase text-[#525252] dark:text-neutral-400 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" /> Active Challenges
              </span>
              <span className="text-2xl font-black font-mono tabular-nums mt-1 block">
                {challenges.length}
              </span>
            </div>
          </div>

          {/* Modality Breakdown */}
          <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
            <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#E53935]" />
              <span>Distance by Activity Category</span>
            </h3>
            {summary.byCategory.length === 0 ? (
              <p className="text-xs text-[#525252] dark:text-neutral-400">
                No cardio activity data recorded across the platform yet.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {summary.byCategory.map((cat) => {
                  const cfg = getActivityConfig(cat.category);
                  return (
                    <div
                      key={cat.category}
                      className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800"
                    >
                      <div className="text-xs font-black">{cfg.label}</div>
                      <div className="text-lg font-black font-mono text-[#E53935] tabular-nums mt-0.5">
                        {cat.distanceKm} KM
                      </div>
                      <div className="text-[11px] font-mono text-[#525252] dark:text-neutral-400">
                        {cat.sessions} sessions
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Platform Cardio Challenges Manager */}
      <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
        <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#D4AF37]" />
          <span>Publish Platform Cardio Challenge</span>
        </h3>

        <form
          onSubmit={(e) => void handleCreateChallenge(e)}
          className="grid sm:grid-cols-4 gap-3 items-end"
        >
          <div className="sm:col-span-2">
            <label className="text-[10px] font-mono uppercase text-[#525252] dark:text-neutral-400 block mb-1">
              Challenge Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Monthly 50K Road Endurance Challenge"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs"
            />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase text-[#525252] dark:text-neutral-400 block mb-1">
              Modality &amp; Target KM
            </label>
            <div className="flex gap-1.5">
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as CardioActivityType | "all")}
                className="flex-1 min-h-[40px] px-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs"
              >
                <option value="all">All</option>
                {CARDIO_ACTIVITY_LIST.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortLabel}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={targetKm}
                onChange={(e) => setTargetKm(e.target.value)}
                className="w-20 min-h-[40px] px-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingChallenge}
            className="min-h-[40px] px-4 rounded-xl bg-[#E53935] hover:bg-[#B80500] text-white text-xs font-black uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{savingChallenge ? "Saving..." : "Publish"}</span>
          </button>
        </form>

        {challenges.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-3 pt-2">
            {challenges.map((ch) => (
              <div
                key={ch.id}
                className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-black">{ch.title}</div>
                  <div className="text-[11px] font-mono text-[#525252] dark:text-neutral-400">
                    Target {ch.targetDistanceKm} KM · {getActivityConfig(ch.activityType).label}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleArchiveChallenge(ch)}
                  className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[11px] font-bold cursor-pointer"
                >
                  Archive
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Public Cardio Community Moderation */}
      <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#E53935]" />
            <span>Public Cardio Feed Moderation ({summary?.publicActivities.length || 0})</span>
          </h3>
          <span className="text-[10px] font-mono text-[#525252] dark:text-neutral-400">
            Private activities are excluded
          </span>
        </div>

        {!summary || summary.publicActivities.length === 0 ? (
          <p className="text-xs text-[#525252] dark:text-neutral-400 py-4 text-center">
            No public community cardio posts currently exist.
          </p>
        ) : (
          <div className="space-y-2.5">
            {summary.publicActivities.map((act) => (
              <div
                key={act.id}
                className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black truncate">{act.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                        act.moderationStatus === "active"
                          ? "bg-emerald-500/20 text-emerald-500"
                          : act.moderationStatus === "reported"
                          ? "bg-amber-500/20 text-amber-500"
                          : "bg-red-500/20 text-red-500"
                      }`}
                    >
                      {act.moderationStatus}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[#525252] dark:text-neutral-400">
                    {act.userDisplayName} · {getActivityConfig(act.activityType).label} ·{" "}
                    {act.distanceKm.toFixed(2)} km · {formatDurationClock(act.movingTimeSec)} ·{" "}
                    {formatPace(act.avgPaceSecPerKm)}/km
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {act.moderationStatus !== "moderated" ? (
                    <button
                      type="button"
                      onClick={() => void handleModerateActivity(act.id, "moderated")}
                      className="min-h-[36px] px-3 rounded-xl bg-red-600/15 border border-red-500/40 text-red-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide Post</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleModerateActivity(act.id, "active")}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-600/15 border border-emerald-500/40 text-emerald-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Guided Cardio Programmes Creator (Strict Empty Initial Policy) */}
      <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
              <Timer className="w-4 h-4 text-[#E10600]" />
              <span>Cardio Programmes ({programmes.length})</span>
            </h3>
            <p className="text-[11px] text-[#666666] dark:text-neutral-400 mt-0.5">
              Publish structured Cardio Programmes to the athlete Cardio Center. New programmes initialize empty until you add drills.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddProgrammeExercise}
            className="min-h-[38px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#E10600]" />
            <span>Add Interval Drill</span>
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveNewProgramme(e)} className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={progTitle}
              onChange={(e) => setProgTitle(e.target.value)}
              placeholder="Programme Title (e.g. Jump Rope HIIT Conditioning)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold"
            />
            <input
              type="text"
              value={progCategory}
              onChange={(e) => setProgCategory(e.target.value)}
              placeholder="Category (e.g. Jump Rope / Cardio Intervals)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs"
            />
            <select
              value={progDifficulty}
              onChange={(e) => setProgDifficulty(e.target.value as any)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          <input
            type="text"
            value={progDescription}
            onChange={(e) => setProgDescription(e.target.value)}
            placeholder="Optional description or coaching brief..."
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs"
          />

          {progExercises.length > 0 && (
            <div className="space-y-2">
              {progExercises.map((ex, idx) => (
                <div
                  key={ex.id}
                  className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={ex.name}
                    onChange={(e) =>
                      setProgExercises((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                    placeholder={`Drill #${idx + 1} name`}
                    className="col-span-2 sm:col-span-5 min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold"
                  />
                  <input
                    type="number"
                    min={5}
                    value={ex.workSeconds}
                    onChange={(e) =>
                      setProgExercises((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, workSeconds: Math.max(5, Number(e.target.value) || 30) } : item
                        )
                      )
                    }
                    title="Work Seconds"
                    className="sm:col-span-2 min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-mono text-center"
                  />
                  <input
                    type="number"
                    min={5}
                    value={ex.restSeconds}
                    onChange={(e) =>
                      setProgExercises((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, restSeconds: Math.max(5, Number(e.target.value) || 20) } : item
                        )
                      )
                    }
                    title="Rest Seconds"
                    className="sm:col-span-2 min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-mono text-center"
                  />
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={ex.sets}
                    onChange={(e) =>
                      setProgExercises((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, sets: Math.max(1, Number(e.target.value) || 1) } : item
                        )
                      )
                    }
                    title="Sets / Rounds"
                    className="sm:col-span-2 min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-mono text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setProgExercises((prev) => prev.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 min-h-[36px] flex items-center justify-center text-red-500 hover:bg-red-500/10 rounded-lg cursor-pointer"
                    aria-label="Remove drill"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={progPublished}
                onChange={(e) => setProgPublished(e.target.checked)}
                className="w-4 h-4 accent-[#E10600]"
              />
              <span>Publish immediately to Cardio Center</span>
            </label>
            <button
              type="submit"
              disabled={savingProgramme}
              className="min-h-[40px] px-4 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{savingProgramme ? "Saving..." : "Save Cardio Programme"}</span>
            </button>
          </div>
        </form>

        {programmes.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-3 pt-2">
            {programmes.map((prog) => (
              <div
                key={prog.id}
                className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">{prog.title}</div>
                  <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
                    {prog.category} · {prog.difficulty} · {prog.exercises.length} drills
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteProgramme(prog.id)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-red-600/10 text-red-500 hover:bg-red-600/20 text-xs font-bold cursor-pointer shrink-0"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
