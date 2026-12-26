import React, { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Check, Download, ShieldCheck } from "lucide-react";
import {
  getNotificationPermission,
  isPushNotificationSupported,
  requestNotificationPermission,
} from "../../../utils/pushNotificationService";
import { detectNotificationEnvironment } from "../../../utils/notificationEnvironment";
import { calculateNutritionTargets } from "../../../utils/nutritionTargets";
import { assessBodySafety } from "../../../utils/bodySafetyRules";
import {
  mapLevelToProgramLevel,
  resolveOnboardingTrack,
  type OnboardingDraft,
  type OnboardingNotificationChoice,
} from "../onboardingConfig";
import { normalizeUserInjuries } from "../../../utils/injuryFilter";

export function StepNotifications({
  choice,
  onChoose,
}: {
  choice?: OnboardingNotificationChoice;
  onChoose: (choice: OnboardingNotificationChoice) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const env = useMemo(() => detectNotificationEnvironment(), []);
  const needsIosInstall = env.environment === "ios_safari_tab";
  const supported = isPushNotificationSupported();
  const currentPerm = getNotificationPermission();

  const handleEnable = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await requestNotificationPermission();
      if (result === "granted") {
        onChoose("enabled");
        setFeedback("Reminders are enabled for this device.");
      } else if (result === "denied") {
        onChoose("not_now");
        setFeedback(env.permissionInstructions.steps.join(" "));
      } else {
        onChoose("not_now");
        setFeedback("Permission was dismissed. You can enable reminders anytime in Settings.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInstallPrompt = () => {
    onChoose("install_required");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center mx-auto">
          <Bell className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-black text-[var(--fg)]">
            Daily training reminders
          </h3>
          <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
            Get branded workout, water, meal, cardio, and habit nudges at your chosen times.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          {needsIosInstall ? (
            <button
              id="onboarding-notifications-install-btn"
              type="button"
              onClick={handleInstallPrompt}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <Download className="w-4 h-4" />
              <span>Add to Home Screen for iOS Push</span>
            </button>
          ) : (
            <button
              id="onboarding-notifications-enable-btn"
              type="button"
              disabled={busy || !supported}
              onClick={handleEnable}
              className="w-full min-h-[52px] px-5 rounded-2xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition disabled:opacity-60"
            >
              {busy ? (
                <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
              ) : (
                <>
                  <Bell className="w-4 h-4" />
                  <span>
                    {choice === "enabled" || currentPerm === "granted"
                      ? "Reminders enabled"
                      : "Enable reminders"}
                  </span>
                </>
              )}
            </button>
          )}

          <button
            id="onboarding-notifications-skip-btn"
            type="button"
            onClick={() => {
              onChoose("not_now");
              setFeedback("No problem. You can turn on reminders anytime in Settings.");
            }}
            className={`w-full min-h-[48px] px-5 rounded-2xl border text-sm font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition ${
              choice === "not_now"
                ? "border-[var(--primary)] bg-[var(--primary)]/8 text-[var(--fg)]"
                : "border-[var(--line)] bg-transparent text-[var(--fg-muted)] hover:bg-[var(--surface-2)]"
            }`}
          >
            <BellOff className="w-4 h-4" />
            <span>Not now</span>
          </button>
        </div>

        {!supported && !needsIosInstall && (
          <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
            {env.missingNativeIntegration ||
              "Push notifications are unavailable in this browser. Tap Not now to continue."}
          </p>
        )}

        {feedback && (
          <p className="text-xs font-semibold text-[var(--fg)] pt-1 leading-relaxed">
            {feedback}
          </p>
        )}
      </div>
    </div>
  );
}

export function StepBuildingPlan({
  draft,
  reducedMotion,
  onReady,
}: {
  draft: OnboardingDraft;
  reducedMotion: boolean;
  onReady: () => void;
}) {
  const [progress, setProgress] = useState(reducedMotion ? 100 : 0);

  // Real calculation using existing shared nutritionTargets & bodySafetyRules utils
  const planSummary = useMemo(() => {
    const track = resolveOnboardingTrack(draft);
    const level = mapLevelToProgramLevel(draft.fitnessLevel);
    const injuries = normalizeUserInjuries(draft.injuries);
    const activityLevel =
      draft.daysPerWeek === 5
        ? "very_active"
        : draft.daysPerWeek === 4
          ? "moderate"
          : "light";
    const nutritionGoal =
      draft.goal === "lose_weight"
        ? "lose"
        : draft.goal === "gain_muscle" || draft.goal === "increase_strength"
          ? "gain"
          : "maintain";

    const safety = assessBodySafety({
      age: draft.age,
      dateOfBirth: draft.dateOfBirth,
      weightKg: draft.weightKg,
      heightCm: draft.heightCm,
    } as any);

    const targets = calculateNutritionTargets({
      weightKg: draft.weightKg,
      heightCm: draft.heightCm,
      age: draft.age,
      dateOfBirth: draft.dateOfBirth,
      gender: draft.gender === "prefer_not_to_say" ? "other" : draft.gender,
      activityLevel,
      goal: safety.restrictDeficit ? "maintain" : nutritionGoal,
      pace: "steady",
    });

    return {
      track,
      level,
      injuryCount: injuries.length,
      safety,
      targets,
    };
  }, [draft]);

  useEffect(() => {
    if (reducedMotion) {
      setProgress(100);
      const doneTimer = window.setTimeout(onReady, 250);
      return () => window.clearTimeout(doneTimer);
    }

    const durationMs = 5600;
    const start = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        window.setTimeout(onReady, 300);
      }
    }, 60);

    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;

  const checklist = [
    {
      threshold: 22,
      label: `Setting ${planSummary.level} ${draft.trainingLocation || "Home"} track (${planSummary.track === "female" ? "Women" : "Men"})`,
    },
    {
      threshold: 48,
      label:
        planSummary.injuryCount > 0
          ? `Applying safety filters for ${planSummary.injuryCount} sensitive ${planSummary.injuryCount === 1 ? "area" : "areas"}`
          : "Checking exercise library and swaps",
    },
    {
      threshold: 76,
      label: planSummary.safety.restrictDeficit
        ? "Applying balanced meal guidance (no calorie deficit)"
        : planSummary.targets
          ? `Calculated daily estimate: ${planSummary.targets.calorieTarget} kcal`
          : "Preparing daily nutrition estimates",
    },
    {
      threshold: 96,
      label: "Saving your onboarding profile locally",
    },
  ];

  return (
    <div className="flex flex-col items-center gap-6 py-2">
      {/* SVG progress ring */}
      <div className="relative w-36 h-36 flex items-center justify-center">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--surface-2)"
            strokeWidth="10"
          />
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: reducedMotion ? "none" : "stroke-dashoffset 80ms linear" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-black tabular-nums text-[var(--fg)]">
            {progress}%
          </span>
        </div>
      </div>

      {/* Real task checklist */}
      <div className="w-full rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 flex flex-col gap-3">
        {checklist.map((item) => {
          const done = progress >= item.threshold;
          return (
            <div key={item.label} className="flex items-center gap-3 text-sm">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  done
                    ? "bg-[var(--success)] text-white"
                    : "bg-[var(--surface-2)] text-transparent border border-[var(--line)]"
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              <span
                className={`leading-snug ${
                  done ? "font-bold text-[var(--fg)]" : "text-[var(--fg-muted)]"
                }`}
              >
                {item.label}
              </span>
            </div>
          );
        })}
      </div>

      {planSummary.targets && !planSummary.safety.restrictDeficit && (
        <div className="w-full grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
            <span className="block text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Calories
            </span>
            <span className="block text-base font-black tabular-nums text-[var(--fg)] mt-0.5">
              {planSummary.targets.calorieTarget}
            </span>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
            <span className="block text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Protein
            </span>
            <span className="block text-base font-black tabular-nums text-[var(--fg)] mt-0.5">
              {planSummary.targets.proteinTargetG}g
            </span>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
            <span className="block text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Water
            </span>
            <span className="block text-base font-black tabular-nums text-[var(--fg)] mt-0.5">
              {(planSummary.targets.waterTargetMl / 1000).toFixed(1)}L
            </span>
          </div>
        </div>
      )}

      {planSummary.safety.restrictDeficit && (
        <div className="w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--fg-muted)] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
          <span>{planSummary.safety.guidanceText}</span>
        </div>
      )}
    </div>
  );
}
