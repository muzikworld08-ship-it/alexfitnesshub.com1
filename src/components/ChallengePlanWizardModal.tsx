import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Dumbbell,
  Home,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import {
  getProgramFallbackArtwork,
  normalizeProgramCatalogKey,
  type ProgramCatalogEntry
} from "../constants/programCatalog";
import { hasPaidAccess } from "../utils/accessControl";
import {
  recommendTrainingForUser,
  type TrainingRecommendationResult
} from "../utils/trainingRecommendationEngine";
import { registerOverlayBackHandler } from "../utils/backNavigation";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import { triggerHaptic } from "../platform/nativeBridge";

interface ChallengePlanWizardModalProps {
  open: boolean;
  mode?: "initial" | "change";
  onClose: () => void;
  onPlanConfirmed?: (program: ProgramCatalogEntry, whyThisFitsYou: string) => void;
}

const TOTAL_QUESTION_STEPS = 8;

const GOAL_OPTIONS = [
  { id: "Fat Loss", label: "Lose weight & belly fat", desc: "Burn fat while staying lean" },
  { id: "Muscle Gain", label: "Build lean muscle", desc: "Add size with structured strength" },
  { id: "Increase Strength", label: "Get stronger", desc: "Lift heavier & master fundamentals" },
  { id: "Tone & Sculpt", label: "Tone & sculpt", desc: "Shape lower body, core & posture" },
  { id: "Posture & Mobility", label: "Fix posture & mobility", desc: "Low-impact joints & spinal care" },
  { id: "Endurance & Stamina", label: "Boost stamina & energy", desc: "Conditioning & heart fitness" }
];

const GENDER_OPTIONS = [
  { id: "Male", label: "Men", track: "male" as const },
  { id: "Female", label: "Women", track: "female" as const }
];

const LEVEL_OPTIONS = [
  { id: "Beginner", label: "Beginner", desc: "New or returning after a break" },
  { id: "Intermediate", label: "Intermediate", desc: "Consistent for a few months" },
  { id: "Advanced", label: "Advanced", desc: "Ready for higher weekly volume" }
];

const LOCATION_OPTIONS = [
  { id: "Home" as const, label: "Home", desc: "Train from home without gym trips" },
  { id: "Gym" as const, label: "Gym", desc: "Access to gym racks, cables & machines" }
];

const HOME_EQUIPMENT_OPTIONS = [
  { id: "Bodyweight Only", label: "No equipment", desc: "Just your body and floor space" },
  { id: "Dumbbells", label: "Dumbbells", desc: "Adjustable or fixed dumbbells" },
  { id: "Resistance Bands", label: "Resistance bands", desc: "Light bands or pull-up bar" }
];

const GYM_EQUIPMENT_OPTIONS = [
  { id: "Full Gym", label: "Full gym equipment", desc: "Machines, barbells, cables & dumbbells" },
  { id: "Dumbbells", label: "Dumbbells & benches", desc: "Free weights only" },
  { id: "Bodyweight Only", label: "Bodyweight area", desc: "Minimal equipment preference" }
];

const DAYS_OPTIONS = [
  { value: 3, label: "3 days a week", desc: "Steady habit with extra recovery" },
  { value: 4, label: "4 days a week", desc: "Balanced weekly rhythm" },
  { value: 5, label: "5 days a week", desc: "High momentum & faster results" },
  { value: 6, label: "6 days a week", desc: "Dedicated athletic schedule" }
];

const TIME_OPTIONS = [
  { value: "15 min", label: "15–20 minutes", desc: "Short & focused daily routine" },
  { value: "30 min", label: "30 minutes", desc: "Efficient standard workout" },
  { value: "45 min", label: "45 minutes", desc: "Complete strength & conditioning" },
  { value: "60 min", label: "60 minutes", desc: "Extended training sessions" }
];

const INJURY_OPTIONS = [
  { id: "none", label: "No injuries" },
  { id: "knee_pain", label: "Knee pain" },
  { id: "lower_back_pain", label: "Lower back pain" },
  { id: "upper_back_pain", label: "Upper back or neck pain" },
  { id: "shoulder_elbow_pain", label: "Shoulder or elbow pain" }
];

export default function ChallengePlanWizardModal({
  open,
  mode = "change",
  onClose,
  onPlanConfirmed
}: ChallengePlanWizardModalProps) {
  const { user, updateProfileDetails, setActiveTrainingProgram } = useApp();
  const { programs } = useProgramCatalog(false);
  const isPaidMember = hasPaidAccess(user);

  const [step, setStep] = useState<number>(1); // 1..8 = questions, 9 = result
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [goal, setGoal] = useState<string>(() => user?.fitnessGoals || "Fat Loss");
  const [gender, setGender] = useState<"Male" | "Female">(() => {
    const g = String(user?.gender || user?.workoutTrack || "").toLowerCase();
    return g === "female" || g === "women" ? "Female" : "Male";
  });
  const [level, setLevel] = useState<"Beginner" | "Intermediate" | "Advanced">(() => {
    const raw = String(user?.fitnessLevel || user?.workoutExperience || "").toLowerCase();
    if (raw.includes("adv")) return "Advanced";
    if (raw.includes("inter")) return "Intermediate";
    return "Beginner";
  });
  const [location, setLocation] = useState<"Home" | "Gym">(() =>
    String(user?.trainingLocation || "").toLowerCase() === "gym" ? "Gym" : "Home"
  );
  const [equipment, setEquipment] = useState<string>(() =>
    String(user?.availableEquipment || (location === "Gym" ? "Full Gym" : "Bodyweight Only"))
  );
  const [daysPerWeek, setDaysPerWeek] = useState<number>(
    () => Number(user?.daysPerWeek || user?.availableDays || 4)
  );
  const [sessionLength, setSessionLength] = useState<string>(
    () => String(user?.sessionLength || "30 min")
  );
  const [injuries, setInjuries] = useState<string[]>(() => {
    const existing = Array.isArray(user?.injuries) ? user.injuries.filter(Boolean) : [];
    return existing.length > 0 ? existing : ["none"];
  });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setSaveError(null);
    return registerOverlayBackHandler("challenge-plan-wizard", () => {
      if (step > 1) {
        setStep((s) => Math.max(1, s - 1));
        return true;
      }
      onClose();
      return true;
    });
  }, [open]);

  const draftProfile = useMemo(
    () => ({
      ...user,
      fitnessGoals: goal,
      gender,
      workoutTrack: gender === "Female" ? ("female" as const) : ("male" as const),
      fitnessLevel: level,
      workoutExperience: level,
      trainingLocation: location,
      availableEquipment: equipment,
      equipment: equipment === "Bodyweight Only" ? [] : [equipment],
      noEquipment: equipment === "Bodyweight Only",
      daysPerWeek,
      availableDays: daysPerWeek,
      preferredTrainingDays: daysPerWeek,
      sessionLength,
      injuries: injuries.includes("none") ? [] : injuries
    }),
    [user, goal, gender, level, location, equipment, daysPerWeek, sessionLength, injuries]
  );

  const matchResult: TrainingRecommendationResult = useMemo(
    () => recommendTrainingForUser(draftProfile, programs, { isPaidMember }),
    [draftProfile, programs, isPaidMember]
  );

  if (!open) return null;

  const matched = matchResult.primaryRecommendation;
  const matchedProgram = matched?.program;
  const whyText =
    matched?.whyThisFitsYou ||
    `Matched to your ${goal.toLowerCase()} goal and ${location.toLowerCase()} schedule.`;

  const toggleInjury = (id: string) => {
    if (id === "none") {
      setInjuries(["none"]);
      return;
    }
    setInjuries((prev) => {
      const cleaned = prev.filter((item) => item !== "none");
      if (cleaned.includes(id)) {
        const next = cleaned.filter((item) => item !== id);
        return next.length > 0 ? next : ["none"];
      }
      return [...cleaned, id];
    });
  };

  const handleConfirmPlan = async () => {
    if (!matchedProgram || saving) return;
    setSaving(true);
    setSaveError(null);
    void triggerHaptic("medium");
    try {
      const cleanInjuries = injuries.includes("none") ? ["none"] : injuries;
      const track: "male" | "female" = gender === "Female" ? "female" : "male";

      await updateProfileDetails({
        fitnessGoals: goal,
        gender,
        workoutTrack: track,
        fitnessLevel: level,
        workoutExperience: level,
        trainingLocation: location,
        availableEquipment: equipment,
        equipment: equipment === "Bodyweight Only" ? [] : [equipment],
        noEquipment: equipment === "Bodyweight Only",
        daysPerWeek,
        availableDays: daysPerWeek,
        preferredTrainingDays: daysPerWeek,
        sessionLength,
        injuries: cleanInjuries,
        healthRestrictions: cleanInjuries.includes("none") ? "None" : cleanInjuries.join(", ")
      });

      const progressKey = matchedProgram.progressKey || matchedProgram.id;
      await setActiveTrainingProgram(progressKey, {
        programId: progressKey,
        programTitle: matchedProgram.title,
        category: matchedProgram.category,
        imageUrl: matchedProgram.thumbnailUrl || matchedProgram.heroImageUrl,
        viewName: matchedProgram.routeView.startsWith("custom-program:")
          ? "custom-program"
          : matchedProgram.routeView,
        totalWorkouts: matchedProgram.totalDays || 30
      });

      try {
        if (user?.uid) {
          window.localStorage.setItem(
            `afh_plan_confirmed_${user.uid}`,
            JSON.stringify({
              programId: normalizeProgramCatalogKey(progressKey),
              whyThisFitsYou: whyText,
              confirmedAt: new Date().toISOString()
            })
          );
        }
      } catch {
        // Ignore storage limits
      }

      onPlanConfirmed?.(matchedProgram, whyText);
      onClose();
    } catch (err: any) {
      setSaveError(err?.message || "Could not save your plan. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const progressPct = step <= TOTAL_QUESTION_STEPS ? (step / TOTAL_QUESTION_STEPS) * 100 : 100;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Personalize your training plan"
    >
      <div className="w-full sm:max-w-lg max-h-[94dvh] sm:rounded-3xl rounded-t-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="px-5 pt-4 pb-3 border-b border-[var(--line)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                aria-label="Previous question"
                className="w-9 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : null}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
                {step <= TOTAL_QUESTION_STEPS
                  ? `Question ${step} of ${TOTAL_QUESTION_STEPS}`
                  : "Your Matched Plan"}
              </p>
              <h2 className="text-sm font-black text-[var(--fg)] truncate">
                {mode === "change" ? "Change My Plan" : "Find Your Plan"}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thin single-color progress track */}
        <div className="h-1 w-full bg-[var(--surface-2)]">
          <div
            className="h-full bg-[var(--primary)] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Question / Result Body (one question per screen) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 1 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                What is your main goal?
              </h3>
              <div className="space-y-2">
                {GOAL_OPTIONS.map((opt) => {
                  const selected = goal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setGoal(opt.id);
                        setStep(2);
                      }}
                      className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--fg)]">{opt.label}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                Which training track is for you?
              </h3>
              <div className="space-y-2.5">
                {GENDER_OPTIONS.map((opt) => {
                  const selected = gender === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setGender(opt.id as "Male" | "Female");
                        setStep(3);
                      }}
                      className={`w-full min-h-[68px] px-4 py-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <span className="text-base font-black text-[var(--fg)]">{opt.label}</span>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                What is your fitness level?
              </h3>
              <div className="space-y-2.5">
                {LEVEL_OPTIONS.map((opt) => {
                  const selected = level === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLevel(opt.id as "Beginner" | "Intermediate" | "Advanced");
                        setStep(4);
                      }}
                      className={`w-full min-h-[64px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-black text-[var(--fg)]">{opt.label}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                Where do you work out?
              </h3>
              <div className="space-y-2.5">
                {LOCATION_OPTIONS.map((opt) => {
                  const selected = location === opt.id;
                  const IconComp = opt.id === "Home" ? Home : Dumbbell;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLocation(opt.id);
                        setEquipment(opt.id === "Gym" ? "Full Gym" : "Bodyweight Only");
                        setStep(5);
                      }}
                      className={`w-full min-h-[72px] px-4 py-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[var(--primary)] shrink-0">
                          <IconComp className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-base font-black text-[var(--fg)]">{opt.label}</p>
                          <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                        </div>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                What equipment do you have?
              </h3>
              <div className="space-y-2.5">
                {(location === "Gym" ? GYM_EQUIPMENT_OPTIONS : HOME_EQUIPMENT_OPTIONS).map((opt) => {
                  const selected = equipment === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setEquipment(opt.id);
                        setStep(6);
                      }}
                      className={`w-full min-h-[64px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-black text-[var(--fg)]">{opt.label}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                How many days per week?
              </h3>
              <div className="space-y-2.5">
                {DAYS_OPTIONS.map((opt) => {
                  const selected = daysPerWeek === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setDaysPerWeek(opt.value);
                        setStep(7);
                      }}
                      className={`w-full min-h-[62px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-black text-[var(--fg)]">{opt.label}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-3">
              <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                How much time per session?
              </h3>
              <div className="space-y-2.5">
                {TIME_OPTIONS.map((opt) => {
                  const selected = sessionLength === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setSessionLength(opt.value);
                        setStep(8);
                      }}
                      className={`w-full min-h-[62px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-black text-[var(--fg)]">{opt.label}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{opt.desc}</p>
                      </div>
                      {selected && <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-xl font-black text-[var(--fg)] leading-tight">
                  Any injuries or joint pain?
                </h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  Select any that apply so your plan stays safe.
                </p>
              </div>
              <div className="space-y-2">
                {INJURY_OPTIONS.map((opt) => {
                  const selected = injuries.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleInjury(opt.id)}
                      className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                        selected
                          ? "bg-[var(--primary)]/10 border-[var(--primary)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <span className="text-sm font-bold text-[var(--fg)]">{opt.label}</span>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          selected
                            ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                            : "border-[var(--line)]"
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setStep(9)}
                className="w-full min-h-[48px] rounded-xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>See My Matched Plan</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 9 && matchedProgram && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[var(--primary)]">
                {matchResult.isSafeBeginnerFallback ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {matchResult.isSafeBeginnerFallback
                    ? "Safe Beginner Plan Selected"
                    : "Your 1 Best-Matching Plan"}
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center gap-3.5">
                  <ProgramThumbnailImage
                    src={matchedProgram.thumbnailUrl}
                    fallbackSrc={getProgramFallbackArtwork(matchedProgram, "thumbnail")}
                    alt={matchedProgram.title}
                    sizeClassName="w-16 h-16"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-base font-black text-[var(--fg)] leading-tight">
                      {matchedProgram.title}
                    </h4>
                    <p className="text-xs font-semibold text-[var(--fg-muted)] mt-1">
                      {matchedProgram.duration} · {location}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3 space-y-1">
                  <p className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
                    Why this fits you
                  </p>
                  <p className="text-xs font-semibold text-[var(--fg)] leading-relaxed">
                    {whyText}
                  </p>
                </div>
              </div>

              {mode === "change" && (
                <p className="text-xs text-[var(--fg-muted)] text-center">
                  Confirming switches your active plan to this program. Your previous plan will be archived with all completed workouts and history preserved in Progress &amp; Profile.
                </p>
              )}

              {saveError && (
                <p className="text-xs font-bold text-[var(--primary)] text-center">
                  {saveError}
                </p>
              )}

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmPlan()}
                  className="w-full min-h-[48px] rounded-xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>{saving ? "Saving Plan..." : "Use This Plan"}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep(1)}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
                >
                  Retake Questions
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
