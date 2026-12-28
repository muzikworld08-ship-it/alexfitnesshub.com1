import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Crown,
  Dumbbell,
  Loader2,
  Medal,
  Share2,
  ShieldCheck,
  Trophy,
  Upload,
} from "lucide-react";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApp } from "../../context/AppContext";
import {
  joinCompetition,
  listCompetitionEntries,
  listCompetitions,
  listLeaderboardRows,
  listStrengthExercises,
  listUserAchievements,
  listUserStrengthRecords,
  submitStrengthRecord,
  updateUnverifiedRecordNotes,
  uploadStrengthEvidence,
} from "../../services/strengthService";
import type {
  CompetitionEntry,
  FitnessCompetition,
  StrengthAchievement,
  StrengthCategory,
  StrengthExercise,
  StrengthLeaderboardRow,
  StrengthPeriod,
  StrengthRecord,
} from "../../types/strength";
import { isEvidenceRequired } from "../../utils/strengthScoring";
import AppPageHeader from "../AppPageHeader";
import {
  EmptyStateCard,
  InlineToast,
  InlineValidationText,
  triggerRecordHaptic,
} from "../ui/InteractivePrimitives";
import StrengthShareCardModal from "./StrengthShareCardModal";

type StrengthTab =
  | "overview"
  | "leaderboards"
  | "competitions"
  | "submit"
  | "achievements"
  | "profile";

const CATEGORY_LABELS: Record<StrengthCategory, string> = {
  upper: "Upper Body",
  lower: "Lower Body",
  calisthenics: "Calisthenics",
  conditioning: "Conditioning",
};

export default function StrengthCenterView({
  embedded = false
}: {
  embedded?: boolean;
} = {}) {
  const { user, updateProfileDetails } = useApp();
  const [tab, setTab] = useState<StrengthTab>("overview");
  const [exercises, setExercises] = useState<StrengthExercise[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<StrengthCategory>("upper");
  const [selectedExId, setSelectedExId] = useState<string>("ex_bench_press");
  const [period, setPeriod] = useState<StrengthPeriod>("all_time");
  const [genderFilter, setGenderFilter] = useState<string>("all");
  const [boardMode, setBoardMode] = useState<"score" | "improved">("score");
  const [leaderboard, setLeaderboard] = useState<StrengthLeaderboardRow[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);

  const [myRecords, setMyRecords] = useState<StrengthRecord[]>([]);
  const [myBadges, setMyBadges] = useState<StrengthAchievement[]>([]);
  const [competitions, setCompetitions] = useState<FitnessCompetition[]>([]);
  const [compEntriesMap, setCompEntriesMap] = useState<Record<string, CompetitionEntry[]>>({});

  // Privacy opt-in toggle (default off per Part 5)
  const [showOnBoards, setShowOnBoards] = useState<boolean>(
    Boolean((user as unknown as Record<string, unknown> | null)?.showOnLeaderboards === true)
  );

  // Submit form
  const [submitExId, setSubmitExId] = useState("ex_bench_press");
  const [weightKg, setWeightKg] = useState("");
  const [reps, setReps] = useState("");
  const [durationSec, setDurationSec] = useState("");
  const [bodyweightKg, setBodyweightKg] = useState("");
  const [notes, setNotes] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Edit unverified record note
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState("");

  // Share modal
  const [shareData, setShareData] = useState<{
    exerciseName: string;
    displayValue: string;
    rank?: number;
    badgeTitle?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    listStrengthExercises(false).then((list) => {
      if (!active) return;
      setExercises(list);
      if (list.length > 0 && !list.some((e) => e.id === selectedExId)) {
        setSelectedExId(list[0].id);
        setSubmitExId(list[0].id);
      }
    });
    listCompetitions().then((list) => {
      if (active) setCompetitions(list);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    Promise.all([
      listUserStrengthRecords(user.uid),
      listUserAchievements(user.uid),
    ]).then(([r, b]) => {
      if (!active) return;
      setMyRecords(r);
      setMyBadges(b);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!selectedExId) return;
    let active = true;
    setLoadingBoard(true);
    listLeaderboardRows({
      exerciseId: selectedExId,
      period,
      gender: genderFilter,
    })
      .then((rows) => {
        if (!active) return;
        const sorted =
          boardMode === "improved"
            ? [...rows].sort((a, b) => (b.improvement || 0) - (a.improvement || 0))
            : rows;
        setLeaderboard(sorted);
      })
      .finally(() => {
        if (active) setLoadingBoard(false);
      });
    return () => {
      active = false;
    };
  }, [selectedExId, period, genderFilter, boardMode]);

  const exercisesInCategory = useMemo(
    () => exercises.filter((e) => e.category === categoryFilter),
    [exercises, categoryFilter]
  );

  const selectedSubmitEx = useMemo(
    () => exercises.find((e) => e.id === submitExId) || exercises[0],
    [exercises, submitExId]
  );

  const needsEvidence = selectedSubmitEx
    ? isEvidenceRequired(selectedSubmitEx, Number(weightKg) || 0, Number(reps) || 0)
    : false;

  const verifiedRecords = useMemo(
    () => myRecords.filter((r) => r.verificationStatus === "verified"),
    [myRecords]
  );

  const chartData = useMemo(
    () =>
      verifiedRecords
        .slice()
        .reverse()
        .map((r) => ({
          date: r.dateKey.slice(5),
          score: r.score,
          name: r.exerciseName,
        })),
    [verifiedRecords]
  );

  const handleToggleOptIn = async () => {
    const next = !showOnBoards;
    setShowOnBoards(next);
    if (updateProfileDetails) {
      try {
        await updateProfileDetails({ showOnLeaderboards: next } as unknown as Record<string, unknown>);
      } catch {
        // local toggle already updated
      }
    }
    setToast(next ? "Visible on leaderboards" : "Hidden from public leaderboards");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) {
      setFormError("Please sign in to submit a strength record.");
      return;
    }
    if (!selectedSubmitEx) {
      setFormError("Select an exercise first.");
      return;
    }
    if (needsEvidence && !evidenceFile) {
      setFormError("This mark requires photo or video evidence (max 50 MB).");
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      let evidenceUrl: string | null = null;
      let evidenceType: "image" | "video" | null = null;
      if (evidenceFile) {
        const uploaded = await uploadStrengthEvidence(user.uid, evidenceFile);
        evidenceUrl = uploaded.url;
        evidenceType = uploaded.type;
      }
      const created = await submitStrengthRecord({
        userId: user.uid,
        username: user.username || user.displayName || "Athlete",
        userPhotoUrl: user.photoURL || "",
        gender: ((user as unknown as Record<string, unknown>).gender as "male" | "female" | "unspecified") || "unspecified",
        exercise: selectedSubmitEx,
        weightKg: weightKg ? Number(weightKg) : null,
        reps: reps ? Number(reps) : null,
        durationSec: durationSec ? Number(durationSec) : null,
        bodyweightKg: bodyweightKg ? Number(bodyweightKg) : null,
        evidenceUrl,
        evidenceType,
        notes,
      });
      setMyRecords((prev) => [created, ...prev]);
      setWeightKg("");
      setReps("");
      setDurationSec("");
      setNotes("");
      setEvidenceFile(null);
      triggerRecordHaptic([18, 28, 18]);
      setToast("Submitted for verification!");
      setTab("profile");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const loadEntries = async (compId: string) => {
    const rows = await listCompetitionEntries(compId);
    setCompEntriesMap((prev) => ({ ...prev, [compId]: rows }));
  };

  const handleJoinComp = async (comp: FitnessCompetition) => {
    if (!user?.uid) {
      setToast("Sign in to join competitions");
      return;
    }
    await joinCompetition({
      competitionId: comp.id,
      userId: user.uid,
      username: user.username || user.displayName || "Athlete",
      userPhotoUrl: user.photoURL || "",
    });
    triggerRecordHaptic(18);
    setToast(`Joined ${comp.title}`);
    await loadEntries(comp.id);
  };

  return (
    <div className={`${embedded ? "w-full max-w-3xl mx-auto px-4 pt-3 pb-6" : "min-h-screen w-full max-w-4xl mx-auto px-4 pt-4 pb-24"} space-y-4 text-[var(--fg)]`}>
      {!embedded && <AppPageHeader title="Strength Rankings" />}

      {/* Navigation Strip */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: "overview" as const, label: "Overview" },
            ...(leaderboard.length > 1 ? [{ id: "leaderboards" as const, label: "Leaderboards" }] : []),
            ...(competitions.length > 0 ? [{ id: "competitions" as const, label: "Competitions" }] : []),
            { id: "submit" as const, label: "Submit" },
            { id: "achievements" as const, label: "Badges" },
            { id: "profile" as const, label: "My Profile" },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer border transition-all ${
              tab === t.id
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)] hover:border-[#E10600]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-[#111111] border border-[#2C2C2C] p-5 text-white space-y-3">
            <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-black uppercase tracking-wider">
              <Crown className="w-4 h-4" /> Verified Athlete Rankings
            </div>
            <h2 className="text-2xl font-black uppercase tracking-tight leading-tight">
              Compete honestly. Earn verified badges.
            </h2>
            <p className="text-xs text-neutral-300 leading-relaxed max-w-xl">
              Track Upper Body, Lower Body, Calisthenics, and Conditioning benchmarks. Heavy lifts and high rep sets require video/photo evidence reviewed by an admin before hitting the podium.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTab("submit")}
                className="px-4 py-2.5 rounded-xl bg-[#E10600] text-white text-xs font-bold cursor-pointer"
              >
                Submit Performance
              </button>
              {leaderboard.length > 1 && (
                <button
                  type="button"
                  onClick={() => setTab("leaderboards")}
                  className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  View Leaderboards
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(["upper", "lower", "calisthenics", "conditioning"] as StrengthCategory[]).map((cat) => {
              const count = exercises.filter((e) => e.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat);
                    const first = exercises.find((e) => e.category === cat);
                    if (first) setSelectedExId(first.id);
                    setTab("leaderboards");
                  }}
                  className="rounded-2xl bg-[#191919] border border-[#2C2C2C] hover:border-[#E10600] p-4 text-left text-white cursor-pointer transition-all"
                >
                  <Dumbbell className="w-4 h-4 text-[#E10600] mb-2" />
                  <p className="text-xs font-black uppercase">{CATEGORY_LABELS[cat]}</p>
                  <p className="text-[11px] text-neutral-400">{count} exercises</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* LEADERBOARDS */}
      {tab === "leaderboards" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#191919] border border-[#2C2C2C] p-3.5 text-white space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(["upper", "lower", "calisthenics", "conditioning"] as StrengthCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat);
                    const first = exercises.find((e) => e.category === cat);
                    if (first) setSelectedExId(first.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    categoryFilter === cat ? "bg-[#E10600] text-white" : "bg-[#222222] text-neutral-300"
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <select
                value={selectedExId}
                onChange={(e) => setSelectedExId(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-xs text-white"
              >
                {exercisesInCategory.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as StrengthPeriod)}
                className="h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-xs text-white"
              >
                <option value="all_time">All-Time</option>
                <option value="weekly">Weekly Champions</option>
                <option value="monthly">Monthly Champions</option>
              </select>
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-xs text-white"
              >
                <option value="all">All divisions</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
              <select
                value={boardMode}
                onChange={(e) => setBoardMode(e.target.value as "score" | "improved")}
                className="h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-xs text-white"
              >
                <option value="score">Best Score</option>
                <option value="improved">Most Improved</option>
              </select>
            </div>

            {/* Opt-in privacy toggle */}
            <div className="flex items-center justify-between pt-1 border-t border-[#2C2C2C] text-xs">
              <span className="text-neutral-300">Show my verified results on leaderboards</span>
              <button
                type="button"
                role="switch"
                aria-checked={showOnBoards}
                onClick={() => void handleToggleOptIn()}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                  showOnBoards ? "bg-[#E10600]" : "bg-[#444]"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    showOnBoards ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          {loadingBoard ? (
            <div className="h-44 rounded-2xl bg-[var(--surface-2)] animate-pulse" />
          ) : leaderboard.length <= 1 ? (
            <EmptyStateCard
              icon={Trophy}
              title="Waiting for more athletes"
              description="Rankings appear once at least 2 verified athletes compete in this lift."
              actionLabel="Submit Performance"
              onAction={() => setTab("submit")}
            />
          ) : (
            <div className="space-y-3">
              {/* Top-3 Gold / Silver / Bronze Podium */}
              <div className="grid grid-cols-3 gap-2">
                {leaderboard.slice(0, 3).map((row, idx) => {
                  const accent =
                    idx === 0
                      ? "border-[#FFD700] text-[#FFD700]"
                      : idx === 1
                        ? "border-[#C0C0C0] text-[#C0C0C0]"
                        : "border-[#CD7F32] text-[#CD7F32]";
                  return (
                    <div
                      key={row.id}
                      className={`rounded-2xl bg-[#191919] border-2 ${accent} p-3 text-center text-white space-y-1`}
                    >
                      <Medal className={`w-5 h-5 mx-auto ${accent.split(" ")[1]}`} />
                      <p className="text-[10px] font-black uppercase">#{idx + 1}</p>
                      <p className="text-xs font-bold truncate">@{row.username.replace(/^@/, "")}</p>
                      <p className="text-sm font-black text-[#E10600] truncate">{row.displayValue}</p>
                    </div>
                  );
                })}
              </div>

              {/* Full Ranked List */}
              <div className="rounded-2xl bg-[#191919] border border-[#2C2C2C] divide-y divide-[#2C2C2C] text-white">
                {leaderboard.map((row, idx) => (
                  <div key={row.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-center text-xs font-black text-neutral-400">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">@{row.username.replace(/^@/, "")}</p>
                        <p className="text-[11px] text-neutral-400 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3 text-[#3DDC84]" /> Verified
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-[#E10600] tabular-nums">{row.displayValue}</p>
                      {boardMode === "improved" && row.improvement ? (
                        <p className="text-[10px] text-[#3DDC84]">+{row.improvement}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* COMPETITIONS */}
      {tab === "competitions" && (
        <div className="space-y-3">
          {competitions.length === 0 ? (
            <EmptyStateCard
              icon={Trophy}
              title="No active competitions"
              description="Check back soon for monthly strength and conditioning challenges."
            />
          ) : (
            competitions.map((comp) => {
              const entries = compEntriesMap[comp.id];
              return (
                <div
                  key={comp.id}
                  className="rounded-2xl bg-[#191919] border border-[#2C2C2C] p-4 text-white space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-[#D4AF37]">
                        {comp.status} · {comp.exerciseName}
                      </span>
                      <h3 className="text-base font-black">{comp.title}</h3>
                      <p className="text-xs text-neutral-300 mt-0.5">{comp.description}</p>
                      <p className="text-[11px] text-neutral-400 mt-1">
                        {comp.startDate} – {comp.endDate} · Rules: {comp.rules}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {comp.status !== "closed" && (
                      <button
                        type="button"
                        onClick={() => void handleJoinComp(comp)}
                        className="px-3.5 py-2 rounded-xl bg-[#E10600] text-white text-xs font-bold cursor-pointer"
                      >
                        Join Competition
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void loadEntries(comp.id)}
                      className="px-3.5 py-2 rounded-xl bg-[#222222] border border-[#333] text-white text-xs font-bold cursor-pointer"
                    >
                      View Standings
                    </button>
                  </div>
                  {entries && (
                    <div className="pt-2 border-t border-[#2C2C2C] space-y-1.5 text-xs">
                      {entries.length === 0 ? (
                        <p className="text-neutral-400">No entries yet.</p>
                      ) : (
                        entries.slice(0, 10).map((e, i) => (
                          <div key={e.id} className="flex justify-between">
                            <span>#{i + 1} @{e.username.replace(/^@/, "")}</span>
                            <span className="font-bold text-[#E10600]">{e.displayValue}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBMIT PERFORMANCE */}
      {tab === "submit" && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#191919] border border-[#2C2C2C] p-4 text-white space-y-3"
        >
          <h3 className="text-base font-black uppercase">Submit Performance</h3>
          <div>
            <label className="text-xs font-bold text-neutral-300">Exercise</label>
            <select
              value={submitExId}
              onChange={(e) => setSubmitExId(e.target.value)}
              className="mt-1 w-full h-11 px-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
            >
              {exercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({CATEGORY_LABELS[ex.category]})
                </option>
              ))}
            </select>
          </div>

          {selectedSubmitEx && (
            <div className="rounded-xl bg-[#222222] border border-[#333] p-3 text-[11px] space-y-1 text-neutral-300">
              <p><strong className="text-white">Safety note:</strong> {selectedSubmitEx.safetyNote}</p>
              <p>
                <strong className="text-[#D4AF37]">Approximate guide:</strong>{" "}
                Beginner {selectedSubmitEx.levelBands.beginner} · Intermediate {selectedSubmitEx.levelBands.intermediate} · Advanced {selectedSubmitEx.levelBands.advanced}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {selectedSubmitEx && (selectedSubmitEx.metric === "1rm" || selectedSubmitEx.metric === "weight_reps") && (
              <div>
                <label className="text-xs font-bold text-neutral-300">Weight (kg)</label>
                <input
                  type="number"
                  step="0.5"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
                />
              </div>
            )}
            {selectedSubmitEx && selectedSubmitEx.metric !== "time_asc" && (
              <div>
                <label className="text-xs font-bold text-neutral-300">
                  {selectedSubmitEx.metric === "skips" ? "Skips" : "Reps"}
                </label>
                <input
                  type="number"
                  min="1"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
                />
              </div>
            )}
            {selectedSubmitEx && selectedSubmitEx.metric === "time_asc" && (
              <div>
                <label className="text-xs font-bold text-neutral-300">Duration (seconds)</label>
                <input
                  type="number"
                  min="1"
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                  className="mt-1 w-full h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-bold text-neutral-300">Bodyweight (kg)</label>
              <input
                type="number"
                step="0.1"
                value={bodyweightKg}
                onChange={(e) => setBodyweightKg(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full h-10 px-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-neutral-300">
              Evidence {needsEvidence ? "(Required for this mark — max 50 MB)" : "(Optional — max 50 MB)"}
            </label>
            <label className="mt-1 flex items-center justify-center gap-2 h-11 rounded-xl bg-[#222222] border border-dashed border-[#444] text-xs font-semibold cursor-pointer hover:border-[#E10600]">
              <Upload className="w-4 h-4 text-[#E10600]" />
              <span className="truncate px-2">{evidenceFile ? evidenceFile.name : "Upload photo or video"}</span>
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div>
            <label className="text-xs font-bold text-neutral-300">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Form cues, equipment used, etc."
              className="mt-1 w-full p-3 rounded-xl bg-[#222222] border border-[#333] text-sm text-white"
            />
          </div>

          <InlineValidationText error={formError} />

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-[#E10600] text-white text-sm font-black uppercase inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>{submitting ? "Submitting..." : "Submit for Verification"}</span>
          </button>
        </form>
      )}

      {/* ACHIEVEMENTS */}
      {tab === "achievements" && (
        <div className="space-y-3">
          {myBadges.length === 0 ? (
            <EmptyStateCard
              icon={Award}
              title="No badges earned yet"
              description="Submit a strength or conditioning record and get it verified to earn badges."
              actionLabel="Submit Performance"
              onAction={() => setTab("submit")}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {myBadges.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl bg-[#191919] border border-[#D4AF37]/50 p-4 text-white flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <Award className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-black text-[#D4AF37]">{b.badgeTitle}</p>
                      <p className="text-xs text-neutral-300 mt-0.5">{b.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Share badge"
                    onClick={() =>
                      setShareData({
                        exerciseName: "Achievement Unlocked",
                        displayValue: b.badgeTitle,
                        badgeTitle: b.badgeTitle,
                      })
                    }
                    className="p-2 rounded-lg bg-[#222] text-white cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MY STRENGTH PROFILE */}
      {tab === "profile" && (
        <div className="space-y-4">
          {chartData.length >= 2 && (
            <div className="rounded-2xl bg-[#191919] border border-[#2C2C2C] p-4 text-white space-y-2">
              <h3 className="text-xs font-black uppercase text-neutral-300">Verified Improvement</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <XAxis dataKey="date" stroke="#888" fontSize={10} />
                    <YAxis stroke="#888" fontSize={10} />
                    <Tooltip
                      contentStyle={{ background: "#111", border: "1px solid #333", fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="score" stroke="#E10600" strokeWidth={2.5} dot={{ fill: "#D4AF37" }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase text-[var(--fg-muted)]">My Submissions</h3>
            {myRecords.length === 0 ? (
              <EmptyStateCard
                icon={Dumbbell}
                title="No submissions yet"
                description="Log your best verified lift, calisthenics set, or cardio trial."
                actionLabel="Submit Now"
                onAction={() => setTab("submit")}
              />
            ) : (
              myRecords.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-[#191919] border border-[#2C2C2C] p-4 text-white space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black">{r.exerciseName}</p>
                      <p className="text-lg font-black text-[#E10600]">{r.displayValue}</p>
                      <p className="text-[11px] text-neutral-400">
                        {r.dateKey} ·{" "}
                        <span
                          className={
                            r.verificationStatus === "verified"
                              ? "text-[#3DDC84] font-bold"
                              : r.verificationStatus === "rejected"
                                ? "text-[#FF5252] font-bold"
                                : "text-[#FFA726] font-bold"
                          }
                        >
                          {r.verificationStatus.toUpperCase()}
                        </span>
                      </p>
                      {r.rejectionReason && (
                        <p className="text-[11px] text-[#FF5252] mt-1">Reason: {r.rejectionReason}</p>
                      )}
                    </div>
                    {r.verificationStatus === "verified" && (
                      <button
                        type="button"
                        onClick={() =>
                          setShareData({
                            exerciseName: r.exerciseName,
                            displayValue: r.displayValue,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#222222] border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" /> Share
                      </button>
                    )}
                  </div>

                  {r.verificationStatus === "pending" && (
                    <div className="pt-2 border-t border-[#2C2C2C]">
                      {editingRecordId === r.id ? (
                        <div className="flex gap-2">
                          <input
                            value={editingNotes}
                            onChange={(e) => setEditingNotes(e.target.value)}
                            className="flex-1 h-9 px-3 rounded-lg bg-[#222222] border border-[#333] text-xs text-white"
                            placeholder="Update note..."
                          />
                          <button
                            type="button"
                            onClick={() => {
                              void updateUnverifiedRecordNotes(r.id, editingNotes).then(() => {
                                setMyRecords((prev) =>
                                  prev.map((x) => (x.id === r.id ? { ...x, notes: editingNotes } : x))
                                );
                                setEditingRecordId(null);
                                setToast("Notes updated");
                              });
                            }}
                            className="px-3 rounded-lg bg-[#E10600] text-white text-xs font-bold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRecordId(r.id);
                            setEditingNotes(r.notes || "");
                          }}
                          className="text-[11px] font-bold text-[#D4AF37] cursor-pointer"
                        >
                          Edit notes
                        </button>
                      )}
                    </div>
                  )}
                  {r.verificationStatus === "verified" && (
                    <div className="inline-flex items-center gap-1 text-[11px] text-[#3DDC84]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Counted on leaderboards
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {shareData && (
        <StrengthShareCardModal
          open={!!shareData}
          onClose={() => setShareData(null)}
          userId={user?.uid}
          username={user?.username || user?.displayName || "Athlete"}
          exerciseName={shareData.exerciseName}
          displayValue={shareData.displayValue}
          rank={shareData.rank}
          badgeTitle={shareData.badgeTitle}
        />
      )}

      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
