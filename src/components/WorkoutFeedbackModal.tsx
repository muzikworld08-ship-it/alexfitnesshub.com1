import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Share2,
  Trophy,
  Utensils,
  X,
} from "lucide-react";
import { triggerHaptic } from "../platform/nativeBridge";
import { getUserTimeZone, msUntilNextMidnight } from "../utils/timezone";
import {
  saveWorkoutFeedback,
  type JointPainLevel,
  type MusclePumpLevel,
  type SorenessLevel,
  type WorkloadLevel,
} from "../services/workoutFeedbackService";

interface WorkoutFeedbackModalProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userTimeZone?: string;
  programId: string;
  workoutTitle: string;
  dayNumber?: number;
  exercisesCount: number;
  setsLogged: number;
  totalVolumeKg: number;
  prsHit: number;
  caloriesBurned?: number;
  onOpenNutrition?: () => void;
  onCompleteConfirmed: () => Promise<void> | void;
}

const SORENESS_OPTIONS: { value: SorenessLevel; label: string }[] = [
  { value: "none", label: "None" },
  { value: "mild", label: "Mild" },
  { value: "moderate", label: "Moderate" },
  { value: "high", label: "High" },
];

const JOINT_PAIN_OPTIONS: { value: JointPainLevel; label: string }[] = [
  { value: "none", label: "None" },
  { value: "mild", label: "Mild" },
  { value: "moderate", label: "Moderate" },
  { value: "sharp", label: "Sharp" },
];

const JOINT_AREAS = ["Knee", "Lower back", "Shoulder", "Elbow", "Wrist", "Hip", "Ankle"];

const PUMP_OPTIONS: { value: MusclePumpLevel; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "good", label: "Good" },
  { value: "great", label: "Great" },
  { value: "strong", label: "Strong" },
];

const WORKLOAD_OPTIONS: { value: WorkloadLevel; label: string }[] = [
  { value: "too_easy", label: "Too easy" },
  { value: "just_right", label: "Just right" },
  { value: "hard", label: "Hard" },
  { value: "too_hard", label: "Too hard" },
];

function formatClockHMS(ms: number): string {
  if (ms <= 0) return "00:00:00";
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

async function renderShareCardBlob(params: {
  workoutTitle: string;
  dayNumber?: number;
  exercisesCount: number;
  setsLogged: number;
  totalVolumeKg: number;
  prsHit: number;
  caloriesBurned?: number;
}): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, "#111827");
  grad.addColorStop(1, "#09090B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1080);

  // Subtle accent bar
  ctx.fillStyle = "#E10600";
  ctx.fillRect(72, 72, 120, 12);

  // Brand mark
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 44px system-ui, -apple-system, sans-serif";
  ctx.fillText("AF  ALEXFITNESSHUB", 72, 152);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "700 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    params.dayNumber ? `DAY ${params.dayNumber} COMPLETED` : "WORKOUT COMPLETED",
    72,
    220
  );

  // Workout title (wrapped if long)
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 62px system-ui, -apple-system, sans-serif";
  const words = params.workoutTitle.slice(0, 60).split(" ");
  let line = "";
  let y = 320;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 930 && line) {
      ctx.fillText(line, 72, y);
      line = w;
      y += 74;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 72, y);

  // Stats grid
  const stats = [
    { label: "EXERCISES", value: String(params.exercisesCount) },
    { label: "SETS LOGGED", value: String(params.setsLogged) },
    {
      label: "TOTAL VOLUME",
      value: params.totalVolumeKg > 0 ? `${params.totalVolumeKg} kg` : "—",
    },
    { label: "NEW PRS", value: String(params.prsHit) },
  ];

  stats.forEach((st, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 72 + col * 484;
    const sy = 560 + row * 190;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    ctx.fillRect(x, sy, 452, 156);
    ctx.strokeRect(x, sy, 452, 156);

    ctx.fillStyle = "#9CA3AF";
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(st.label, x + 32, sy + 52);

    ctx.fillStyle = st.label === "NEW PRS" && params.prsHit > 0 ? "#FBBF24" : "#FFFFFF";
    ctx.font = "900 58px system-ui, -apple-system, sans-serif";
    ctx.fillText(st.value, x + 32, sy + 122);
  });

  if (typeof params.caloriesBurned === "number" && params.caloriesBurned > 0) {
    ctx.fillStyle = "#E5E7EB";
    ctx.font = "700 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(`Estimated burn: ${params.caloriesBurned} kcal`, 72, 990);
  }

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export default function WorkoutFeedbackModal({
  open,
  onClose,
  userId,
  userName,
  userEmail,
  userTimeZone,
  programId,
  workoutTitle,
  dayNumber,
  exercisesCount,
  setsLogged,
  totalVolumeKg,
  prsHit,
  caloriesBurned,
  onOpenNutrition,
  onCompleteConfirmed,
}: WorkoutFeedbackModalProps) {
  const activeTz = getUserTimeZone(userTimeZone);
  const [step, setStep] = useState<"feedback" | "congrats">("feedback");
  const [soreness, setSoreness] = useState<SorenessLevel>("mild");
  const [jointPain, setJointPain] = useState<JointPainLevel>("none");
  const [joints, setJoints] = useState<string[]>([]);
  const [pump, setPump] = useState<MusclePumpLevel>("good");
  const [workload, setWorkload] = useState<WorkloadLevel>("just_right");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [midnightMs, setMidnightMs] = useState<number>(() =>
    msUntilNextMidnight(Date.now(), activeTz)
  );

  useEffect(() => {
    if (!open) return;
    setStep("feedback");
    setSaveError(null);
    setShareStatus(null);
  }, [open]);

  useEffect(() => {
    if (!open || step !== "congrats") return;
    const tick = () => setMidnightMs(msUntilNextMidnight(Date.now(), activeTz));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [open, step, activeTz]);

  if (!open) return null;

  const hasJointPain = jointPain !== "none";

  const toggleJoint = (j: string) => {
    setJoints((prev) =>
      prev.includes(j) ? prev.filter((item) => item !== j) : [...prev, j]
    );
  };

  const handleSubmitFeedback = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveWorkoutFeedback({
        userId: userId || "guest",
        userName,
        userEmail,
        programId,
        workoutTitle,
        dayNumber,
        soreness,
        jointPain,
        joints: hasJointPain ? joints : [],
        pump,
        workload,
        note,
        setsLogged,
        totalVolumeKg,
        prsHit,
      });
      await onCompleteConfirmed();
      void triggerHaptic("medium");
      setStep("congrats");
    } catch (err: any) {
      setSaveError(err?.message || "Could not save your feedback. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleShareImage = async () => {
    setShareStatus(null);
    const blob = await renderShareCardBlob({
      workoutTitle,
      dayNumber,
      exercisesCount,
      setsLogged,
      totalVolumeKg,
      prsHit,
      caloriesBurned,
    });
    if (!blob) {
      setShareStatus("Could not generate share image on this browser.");
      return;
    }
    const file = new File([blob], "alexfitnesshub-workout.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `Completed ${workoutTitle}`,
          text: `Finished ${workoutTitle} on AlexFitnessHub!`,
          files: [file],
        });
        setShareStatus("Shared successfully.");
        return;
      } catch {
        // User cancelled share or fallback to download
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "alexfitnesshub-workout.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setShareStatus("Share card downloaded as PNG.");
  };

  const modal = (
    <div
      data-testid="workout-feedback-modal"
      className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-xs overflow-y-auto p-3 pt-6 pb-20 flex items-center justify-center"
    >
      <div className="relative w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-3xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] p-5 shadow-2xl space-y-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close workout feedback"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {step === "feedback" ? (
          <>
            <div className="pr-8 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--primary)]">
                Quick Check-In
              </p>
              <h2 className="text-xl font-black tracking-tight text-[var(--fg)]">
                How did this workout feel?
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {workoutTitle} · {setsLogged} sets logged
                {prsHit > 0 ? ` · ${prsHit} PR` : ""}
              </p>
            </div>

            {/* Soreness */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[var(--fg)]">Soreness</span>
              <div className="grid grid-cols-4 gap-1.5">
                {SORENESS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSoreness(opt.value)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer transition ${
                      soreness === opt.value
                        ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                        : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Joint Pain */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[var(--fg)]">Joint Pain</span>
              <div className="grid grid-cols-4 gap-1.5">
                {JOINT_PAIN_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setJointPain(opt.value)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer transition ${
                      jointPain === opt.value
                        ? opt.value === "none"
                          ? "bg-[var(--success)] border-[var(--success)] text-white"
                          : "bg-amber-600 border-amber-600 text-white"
                        : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {hasJointPain && (
                <div className="space-y-2 pt-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {JOINT_AREAS.map((area) => {
                      const active = joints.includes(area);
                      return (
                        <button
                          key={area}
                          type="button"
                          onClick={() => toggleJoint(area)}
                          className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            active
                              ? "bg-amber-500/20 border-amber-500 text-amber-800 dark:text-amber-300"
                              : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
                          }`}
                        >
                          {area}
                        </button>
                      );
                    })}
                  </div>
                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/40 p-3 flex items-start gap-2.5 text-xs text-[var(--fg)]">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>Safety notice:</strong> We cannot diagnose injuries. If you experience joint pain, pause aggravating movements and consult a qualified healthcare professional or physiotherapist. Your check-in will be flagged for coach review.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Muscle Pump */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[var(--fg)]">Muscle Pump</span>
              <div className="grid grid-cols-4 gap-1.5">
                {PUMP_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPump(opt.value)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer transition ${
                      pump === opt.value
                        ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                        : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Workload */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-[var(--fg)]">Workload</span>
              <div className="grid grid-cols-2 gap-1.5">
                {WORKLOAD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setWorkload(opt.value)}
                    className={`min-h-[38px] rounded-xl border text-xs font-bold cursor-pointer transition ${
                      workload === opt.value
                        ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                        : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional note */}
            <div className="space-y-1">
              <label
                htmlFor="workout-feedback-note"
                className="text-xs font-bold text-[var(--fg)]"
              >
                Optional note (max 300 chars)
              </label>
              <textarea
                id="workout-feedback-note"
                rows={2}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Any exercise that felt great or uncomfortable..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)] focus:outline-none focus:border-[var(--primary)] resize-none"
              />
            </div>

            {saveError && (
              <p className="text-xs font-bold text-[var(--danger)]">{saveError}</p>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSubmitFeedback()}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] hover:opacity-90 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Feedback & Finish"}</span>
            </button>
          </>
        ) : (
          <div className="text-center space-y-4 pt-1">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--success)]/15 border border-[var(--success)]/35 text-[var(--success)] flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-black tracking-tight text-[var(--fg)]">
                Congratulations!
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {workoutTitle} saved{hasJointPain ? " · Flagged for coach review" : ""}.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-left">
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                  Sets Logged
                </span>
                <span className="text-xl font-mono font-black text-[var(--fg)] tabular-nums">
                  {setsLogged}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                  Total Volume
                </span>
                <span className="text-xl font-mono font-black text-[var(--fg)] tabular-nums">
                  {totalVolumeKg > 0 ? `${totalVolumeKg} kg` : "—"}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                  Exercises
                </span>
                <span className="text-xl font-mono font-black text-[var(--fg)] tabular-nums">
                  {exercisesCount}
                </span>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                  New PRs
                </span>
                <span className="text-xl font-mono font-black text-amber-500 tabular-nums">
                  {prsHit}
                </span>
              </div>
            </div>

            {/* Share Image Action */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => void handleShareImage()}
                className="w-full min-h-[44px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                {typeof navigator !== "undefined" && typeof navigator.share === "function" ? (
                  <Share2 className="w-4 h-4 text-[var(--primary)]" />
                ) : (
                  <Download className="w-4 h-4 text-[var(--primary)]" />
                )}
                <span>Share Workout Card</span>
              </button>
              {shareStatus && (
                <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                  {shareStatus}
                </p>
              )}
            </div>

            {/* Midnight Countdown */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--warning)]">
                <Clock className="w-3.5 h-3.5" />
                <span>Next workout unlocks at midnight</span>
              </div>
              <div className="text-3xl font-mono font-black tabular-nums text-[var(--fg)]">
                {formatClockHMS(midnightMs)}
              </div>
              <p className="text-[10px] text-[var(--fg-muted)]">{activeTz}</p>
            </div>

            {/* Go to Nutrition CTA */}
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenNutrition) onOpenNutrition();
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Utensils className="w-4 h-4" />
              <span>Go to Nutrition</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
