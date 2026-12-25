import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Tag,
  XCircle
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { useProgramCatalog } from "../../hooks/useProgramCatalog";
import { fetchWithFirebaseAuth } from "../../lib/firebase";
import { INJURY_FILTER_RULES } from "../../utils/injuryFilter";
import AdminJointPainReviewsCard from "./AdminJointPainReviewsCard";
import {
  fetchAiPlanReviewQueue,
  fetchExerciseSafetyTags,
  saveAiWorkoutPlan,
  saveExerciseSafetyTag,
  updateAiPlanReviewStatus,
  type AiPlanReviewIndexDoc,
  type AiWorkoutPlanDoc,
  type ExerciseSafetyTagDoc,
  type TagReviewStatus,
  type WorkoutLevelKey
} from "../../services/aiWorkoutRulesService";

const EQUIPMENT_CHOICES = [
  "bodyweight",
  "dumbbells",
  "barbell",
  "resistance bands",
  "kettlebell",
  "pull-up bar",
  "bench",
  "cable",
  "machine",
];

const LEVEL_CHOICES: WorkoutLevelKey[] = ["beginner", "intermediate", "advanced"];

export default function AdminAiWorkoutRulesPanel() {
  const { user, exercises, allSystemUsers } = useApp();
  const { programs } = useProgramCatalog(true);

  const [subTab, setSubTab] = useState<"generator" | "queue" | "tags">("generator");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Generator state
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [level, setLevel] = useState<WorkoutLevelKey>("beginner");
  const [location, setLocation] = useState<"home" | "gym" | "both">("home");
  const [selectedEquipment, setSelectedEquipment] = useState<string[]>(["bodyweight", "dumbbells"]);
  const [selectedInjuries, setSelectedInjuries] = useState<string[]>([]);
  const [daysCount, setDaysCount] = useState<number>(3);
  const [goal, setGoal] = useState<string>("Build strength safely with consistent form");
  const [generating, setGenerating] = useState(false);
  const [lastGeneratedPlan, setLastGeneratedPlan] = useState<AiWorkoutPlanDoc | null>(null);

  // Tags & Queue state
  const [tags, setTags] = useState<ExerciseSafetyTagDoc[]>([]);
  const [queue, setQueue] = useState<AiPlanReviewIndexDoc[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [queueFilter, setQueueFilter] = useState<"all" | "awaiting_review" | "draft" | "approved" | "rejected">("all");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Tag editor quick form
  const [tagExerciseId, setTagExerciseId] = useState<string>("");
  const [tagLocations, setTagLocations] = useState<string[]>(["home", "gym"]);
  const [tagLevels, setTagLevels] = useState<WorkoutLevelKey[]>(["beginner", "intermediate", "advanced"]);
  const [tagInjuryFlags, setTagInjuryFlags] = useState<string[]>([]);
  const [savingTag, setSavingTag] = useState(false);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) || programs[0] || null,
    [programs, selectedProgramId]
  );

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      setSelectedProgramId(programs[0].id);
    }
  }, [programs, selectedProgramId]);

  const approvedTagsMap = useMemo(() => {
    const map = new Map<string, ExerciseSafetyTagDoc>();
    for (const t of tags) {
      if (t.status === "approved") {
        map.set(t.exerciseId, t);
      }
    }
    return map;
  }, [tags]);

  const loadTags = async () => {
    setLoadingTags(true);
    try {
      const list = await fetchExerciseSafetyTags();
      setTags(list);
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Could not load exercise safety tags." });
    } finally {
      setLoadingTags(false);
    }
  };

  const loadQueue = async () => {
    setLoadingQueue(true);
    try {
      const list = await fetchAiPlanReviewQueue();
      setQueue(list);
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Could not load AI plan approval queue." });
    } finally {
      setLoadingQueue(false);
    }
  };

  useEffect(() => {
    void loadTags();
    void loadQueue();
  }, []);

  const toggleItem = <T extends string>(arr: T[], item: T, setFn: (next: T[]) => void) => {
    setFn(arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item]);
  };

  const handleGenerate = async (isTestCopy: boolean) => {
    if (!selectedProgram) {
      setNotice({ type: "err", text: "Choose a challenge first." });
      return;
    }
    if (!isTestCopy && selectedProgram.aiRulesEnabled !== true) {
      setNotice({
        type: "err",
        text: `AI Workout Rules are turned OFF for "${selectedProgram.title}". Turn them on under Programs & Images first, or run an unpublished Test Copy.`,
      });
      return;
    }
    if (!isTestCopy && !selectedUserId) {
      setNotice({ type: "err", text: "Select a member to save a member plan, or use Generate Test Copy." });
      return;
    }

    setNotice(null);
    setGenerating(true);

    try {
      // Build verified candidate catalog from the live exercise library + APPROVED safety tags only
      const candidates = exercises.slice(0, 400).map((ex) => {
        const approved = approvedTagsMap.get(ex.id);
        return {
          id: ex.id,
          name: ex.name,
          equipment: approved?.equipment || (Array.isArray((ex as any).equipment) ? (ex as any).equipment.join(", ") : String((ex as any).equipment || "bodyweight")),
          muscleGroup: Array.isArray((ex as any).muscleGroups) ? (ex as any).muscleGroups.join(", ") : String((ex as any).muscleGroup || (ex as any).category || ""),
          category: String((ex as any).category || ""),
          locations: approved ? approved.locations : [],
          levels: approved ? approved.levels : [],
          approvedInjuryFlags: approved ? approved.injuryFlags : [],
        };
      });

      const res = await fetchWithFirebaseAuth("/api/admin/ai-workout-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          programId: selectedProgram.id,
          programTitle: selectedProgram.title,
          level,
          location,
          equipment: selectedEquipment,
          injuries: selectedInjuries,
          daysCount,
          goal,
          candidates,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Server returned ${res.status}`);
      }

      const targetMember = allSystemUsers.find((u) => u.uid === selectedUserId);
      const targetUserId = isTestCopy ? (user?.uid || "admin_test") : selectedUserId;
      const hasInjuries = selectedInjuries.length > 0;
      const nowIso = new Date().toISOString();
      const planId = `${isTestCopy ? "test" : "plan"}_${selectedProgram.id}_${level}_${Date.now()}`;

      const planDoc: AiWorkoutPlanDoc = {
        planId,
        userId: targetUserId,
        userEmail: isTestCopy ? user?.email : targetMember?.email,
        userName: isTestCopy ? "Admin Test Copy" : targetMember?.displayName || targetMember?.email,
        programId: selectedProgram.id,
        level,
        location,
        equipment: selectedEquipment,
        hasInjuries,
        injuries: selectedInjuries,
        status: isTestCopy ? "draft" : hasInjuries ? "awaiting_review" : "draft",
        isTestCopy,
        published: false,
        title: data.plan.title,
        summary: data.plan.summary,
        safetyNotice: data.safetyNotice,
        droppedUnverifiedCount: Number(data.droppedUnverifiedCount) || 0,
        days: data.plan.days,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: user?.email || "admin",
      };

      await saveAiWorkoutPlan(planDoc);
      setLastGeneratedPlan(planDoc);
      setQueue((prev) => [
        {
          planId: planDoc.planId,
          userId: planDoc.userId,
          userEmail: planDoc.userEmail,
          userName: planDoc.userName,
          programId: planDoc.programId,
          level: planDoc.level,
          status: planDoc.status,
          isTestCopy: planDoc.isTestCopy,
          published: planDoc.published,
          hasInjuries: planDoc.hasInjuries,
          injuries: planDoc.injuries,
          title: planDoc.title,
          createdAt: planDoc.createdAt,
          updatedAt: planDoc.updatedAt,
        },
        ...prev,
      ]);

      setNotice({
        type: "ok",
        text: isTestCopy
          ? `Unpublished test copy saved (${planDoc.days.length} days, ${planDoc.droppedUnverifiedCount} unverified IDs dropped).`
          : hasInjuries
            ? `Injured user plan routed to Awaiting review. Coach approval is required before publishing.`
            : `Draft plan saved to member's separate AI plan document (not published yet).`,
      });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Failed generating AI workout plan." });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveTag = async (status: TagReviewStatus) => {
    const ex = exercises.find((e) => e.id === tagExerciseId);
    if (!ex) {
      setNotice({ type: "err", text: "Choose a library exercise first." });
      return;
    }
    setSavingTag(true);
    setNotice(null);
    try {
      const payload: Omit<ExerciseSafetyTagDoc, "updatedAt"> = {
        exerciseId: ex.id,
        exerciseName: ex.name,
        equipment: String((ex as any).equipment || "bodyweight"),
        locations: tagLocations,
        levels: tagLevels,
        injuryFlags: tagInjuryFlags,
        status,
        updatedBy: user?.email || "admin",
      };
      await saveExerciseSafetyTag(payload);
      await loadTags();
      setNotice({ type: "ok", text: `Saved safety tag for "${ex.name}" as ${status}.` });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Could not save exercise safety tag." });
    } finally {
      setSavingTag(false);
    }
  };

  const handleQuickTagStatus = async (tag: ExerciseSafetyTagDoc, status: TagReviewStatus) => {
    setNotice(null);
    try {
      await saveExerciseSafetyTag({
        ...tag,
        status,
        updatedBy: user?.email || "admin",
      });
      await loadTags();
      setNotice({ type: "ok", text: `"${tag.exerciseName}" tag marked ${status}.` });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Failed updating tag status." });
    }
  };

  const handleReviewDecision = async (item: AiPlanReviewIndexDoc, decision: "approved" | "rejected") => {
    if (item.isTestCopy && decision === "approved") {
      setNotice({ type: "err", text: "Test copies stay unpublished. Generate a member plan to publish." });
      return;
    }
    setNotice(null);
    try {
      await updateAiPlanReviewStatus({
        userId: item.userId,
        planId: item.planId,
        status: decision,
        published: decision === "approved",
        reviewNote: reviewNotes[item.planId] || "",
        reviewedBy: user?.email || "admin",
      });
      await loadQueue();
      setNotice({
        type: "ok",
        text: decision === "approved"
          ? `Plan "${item.title}" approved and published for the member.`
          : `Plan "${item.title}" rejected.`,
      });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Failed updating review decision." });
    }
  };

  const filteredQueue = queue.filter((q) => (queueFilter === "all" ? true : q.status === queueFilter));
  const awaitingCount = queue.filter((q) => q.status === "awaiting_review").length;
  const pendingTagsCount = tags.filter((t) => t.status === "pending").length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#E10600]" />
              AI Workout Rules &amp; Approval Queue
            </h3>
            <p className="text-xs text-[#525252] dark:text-neutral-400 mt-1">
              Server-side Gemini plans using only verified library IDs filtered by equipment, location, level, and coach-approved injury tags. Separate from Beginner / Intermediate / Advanced drill storage.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab("generator")}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === "generator"
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-neutral-700"
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Plan Generator &amp; Test Copy</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab("queue")}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === "queue"
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-neutral-700"
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Approval Queue ({awaitingCount} awaiting)</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab("tags")}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === "tags"
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-neutral-700"
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Exercise Safety Tags ({pendingTagsCount} pending)</span>
          </button>
        </div>

        {notice && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
              notice.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 border-red-500/30 text-[#E10600] dark:text-red-300"
            }`}
          >
            {notice.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* SUB-TAB 1: GENERATOR & TEST COPY */}
      {subTab === "generator" && (
        <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
                Challenge / Program
              </label>
              <select
                value={selectedProgramId}
                onChange={(e) => setSelectedProgramId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold text-[#171717] dark:text-white"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} {p.aiRulesEnabled ? "(AI Rules ON)" : "(AI Rules OFF)"}
                  </option>
                ))}
              </select>
              {selectedProgram && selectedProgram.aiRulesEnabled !== true && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                  AI Rules are OFF for this challenge. Enable in Programs &amp; Images before generating member plans (Test Copy works anytime).
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
                Member (for non-test plans)
              </label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold text-[#171717] dark:text-white"
              >
                <option value="">Select member (optional for Test Copy)</option>
                {allSystemUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName || u.email} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
                Difficulty Level (kept separate from drill storage)
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as WorkoutLevelKey)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold text-[#171717] dark:text-white capitalize"
              >
                {LEVEL_CHOICES.map((lv) => (
                  <option key={lv} value={lv}>{lv}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
                  Location
                </label>
                <select
                  value={location}
                  onChange={(e) => setLocation(e.target.value as "home" | "gym" | "both")}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold text-[#171717] dark:text-white"
                >
                  <option value="home">Home</option>
                  <option value="gym">Gym</option>
                  <option value="both">Both</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
                  Days (1–7)
                </label>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={daysCount}
                  onChange={(e) => setDaysCount(Math.max(1, Math.min(7, Number(e.target.value) || 3)))}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold text-[#171717] dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400">
              Available Equipment
            </span>
            <div className="flex flex-wrap gap-2">
              {EQUIPMENT_CHOICES.map((eq) => {
                const active = selectedEquipment.includes(eq);
                return (
                  <button
                    key={eq}
                    type="button"
                    onClick={() => toggleItem(selectedEquipment, eq, setSelectedEquipment)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border capitalize cursor-pointer transition ${
                      active
                        ? "bg-[#E10600] text-white border-[#E10600]"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                    }`}
                  >
                    {eq}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400">
              Reported Injuries (filters approved tags &amp; routes plan to Awaiting review)
            </span>
            <div className="flex flex-wrap gap-2">
              {INJURY_FILTER_RULES.map((rule) => {
                const active = selectedInjuries.includes(rule.id);
                return (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => toggleItem(selectedInjuries, rule.id, setSelectedInjuries)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                      active
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                    }`}
                  >
                    {rule.label}
                  </button>
                );
              })}
            </div>
            {selectedInjuries.length > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Injured user plans automatically enter <strong>Awaiting review</strong>. Not medical advice — consult a professional for pain.</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-[#525252] dark:text-neutral-400 mb-1">
              Training Focus / Goal
            </label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              maxLength={160}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs text-[#171717] dark:text-white"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171717] dark:bg-white text-white dark:text-[#171717] text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
              <span>Generate Unpublished Test Copy</span>
            </button>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {generating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>Generate Member Plan</span>
            </button>
          </div>

          {lastGeneratedPlan && (
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white">{lastGeneratedPlan.title}</h4>
                  <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                    Status: <strong className="uppercase">{lastGeneratedPlan.status.replace("_", " ")}</strong> ·{" "}
                    {lastGeneratedPlan.isTestCopy ? "Unpublished Test Copy" : lastGeneratedPlan.published ? "Published" : "Unpublished"} ·{" "}
                    Dropped unverified IDs: <strong>{lastGeneratedPlan.droppedUnverifiedCount}</strong>
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#525252] dark:text-neutral-300">{lastGeneratedPlan.safetyNotice}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {lastGeneratedPlan.days.map((d) => (
                  <div key={d.dayNumber} className="p-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5">
                    <div className="text-xs font-bold text-[#171717] dark:text-white">
                      Day {d.dayNumber}: {d.title} ({d.focus})
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#525252] dark:text-neutral-300">
                      {d.drills.map((dr, i) => (
                        <li key={`${dr.exerciseId}-${i}`}>
                          <strong>{dr.exerciseName}</strong> <span className="font-mono opacity-75">[{dr.exerciseId}]</span> — {dr.sets}×{dr.reps}, rest {dr.restSeconds}s
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: APPROVAL QUEUE */}
      {subTab === "queue" && (
        <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {(["all", "awaiting_review", "draft", "approved", "rejected"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setQueueFilter(status)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold border capitalize cursor-pointer ${
                    queueFilter === status
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                  }`}
                >
                  {status.replace("_", " ")}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadQueue()}
              disabled={loadingQueue}
              className="px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingQueue ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          {filteredQueue.length === 0 ? (
            <p className="text-xs text-[#525252] dark:text-neutral-400">No AI plans in this filter yet.</p>
          ) : (
            <div className="space-y-3">
              {filteredQueue.map((item) => (
                <div key={item.planId} className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-[#171717] dark:text-white">{item.title}</div>
                      <div className="text-[11px] text-[#525252] dark:text-neutral-400">
                        {item.userName || item.userEmail || item.userId} · {item.programId} · {item.level} ·{" "}
                        <strong className="uppercase">{item.status.replace("_", " ")}</strong>
                        {item.isTestCopy ? " · Test Copy (unpublished)" : ""}
                      </div>
                      {item.hasInjuries && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                          Injuries flagged: {item.injuries.join(", ")}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Optional coach review note..."
                      value={reviewNotes[item.planId] || ""}
                      onChange={(e) => setReviewNotes((prev) => ({ ...prev, [item.planId]: e.target.value }))}
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-700 text-xs text-[#171717] dark:text-white"
                    />
                    {!item.isTestCopy && (
                      <button
                        type="button"
                        onClick={() => void handleReviewDecision(item, "approved")}
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Publish</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleReviewDecision(item, "rejected")}
                      className="min-h-[38px] px-3 rounded-xl bg-[#E10600] text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="pt-2">
            <AdminJointPainReviewsCard />
          </div>
        </div>
      )}

      {/* SUB-TAB 3: EXERCISE SAFETY TAGS */}
      {subTab === "tags" && (
        <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-5">
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
              Add / Update Exercise Tag
            </h4>
            <select
              value={tagExerciseId}
              onChange={(e) => setTagExerciseId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-700 text-xs text-[#171717] dark:text-white"
            >
              <option value="">Select exercise from library...</option>
              {exercises.slice(0, 300).map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} [{ex.id}]
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-3 text-xs">
              <div className="space-y-1">
                <span className="block font-mono text-[10px] uppercase text-[#525252] dark:text-neutral-400">Locations</span>
                <div className="flex gap-1.5">
                  {(["home", "gym"] as const).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleItem(tagLocations, loc, setTagLocations)}
                      className={`px-2.5 py-1 rounded-lg border capitalize cursor-pointer ${
                        tagLocations.includes(loc) ? "bg-[#E10600] text-white border-[#E10600]" : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-700"
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block font-mono text-[10px] uppercase text-[#525252] dark:text-neutral-400">Levels</span>
                <div className="flex gap-1.5">
                  {LEVEL_CHOICES.map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => toggleItem(tagLevels, lv, setTagLevels)}
                      className={`px-2.5 py-1 rounded-lg border capitalize cursor-pointer ${
                        tagLevels.includes(lv) ? "bg-[#E10600] text-white border-[#E10600]" : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-700"
                      }`}
                    >
                      {lv}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block font-mono text-[10px] uppercase text-[#525252] dark:text-neutral-400">Injury Flags (avoid when flagged)</span>
                <div className="flex flex-wrap gap-1.5">
                  {INJURY_FILTER_RULES.map((rule) => (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => toggleItem(tagInjuryFlags, rule.id, setTagInjuryFlags)}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                        tagInjuryFlags.includes(rule.id) ? "bg-amber-600 text-white border-amber-600" : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-700"
                      }`}
                    >
                      {rule.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingTag}
                onClick={() => void handleSaveTag("pending")}
                className="min-h-[38px] px-3 rounded-xl bg-[#171717] dark:bg-white text-white dark:text-[#171717] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save as Pending
              </button>
              <button
                type="button"
                disabled={savingTag}
                onClick={() => void handleSaveTag("approved")}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Save &amp; Approve
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#171717] dark:text-white">
                Existing Safety Tags ({tags.length})
              </span>
              <button
                type="button"
                onClick={() => void loadTags()}
                disabled={loadingTags}
                className="px-3 py-1 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingTags ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>

            {tags.length === 0 ? (
              <p className="text-xs text-[#525252] dark:text-neutral-400">No exercise tags added yet. Only approved tags filter AI workout plans.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {tags.map((t) => (
                  <div key={t.exerciseId} className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#171717] dark:text-white">{t.exerciseName}</div>
                        <div className="text-[10px] font-mono text-[#525252] dark:text-neutral-400">{t.exerciseId} · {t.status.toUpperCase()}</div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => void handleQuickTagStatus(t, "approved")}
                          className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickTagStatus(t, "rejected")}
                          className="px-2 py-1 rounded-lg bg-[#E10600] text-white text-[10px] font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] text-[#525252] dark:text-neutral-300">
                      Locations: {t.locations.join(", ") || "any"} · Levels: {t.levels.join(", ") || "any"} · Flags: {t.injuryFlags.join(", ") || "none"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
