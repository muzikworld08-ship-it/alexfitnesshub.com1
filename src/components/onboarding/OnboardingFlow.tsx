import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { hasPaidAccess } from "../../utils/accessControl";
import {
  ONBOARDING_STEPS,
  ONBOARDING_TOTAL_STEPS,
  calculateFitnessAgeEstimate,
  loadOnboardingDraft,
  parseStartStepFromPath,
  resolveOnboardingTrack,
  saveOnboardingDraft,
  type OnboardingDraft,
} from "./onboardingConfig";
import {
  markOnboardingPricingSeen,
  saveCompletedOnboardingDraft,
} from "./onboardingPersistence";
import { PrimaryContinueButton } from "./OnboardingPrimitives";
import OnboardingPricingScreen from "./OnboardingPricingScreen";
import StepGender from "./steps/StepGender";
import {
  StepFitnessLevel,
  StepGoal,
  StepInjuries,
  StepSessionLength,
} from "./steps/StepBasics";
import StepTargetZones from "./steps/StepTargetZones";
import StepStrengthChart from "./steps/StepStrengthChart";
import StepBodyRulers, { type BodyRulerSubStep } from "./steps/StepBodyRulers";
import { StepDiet, StepSchedule, StepWater } from "./steps/StepHabits";
import StepLocationEquipment from "./steps/StepLocationEquipment";
import {
  StepFitnessAge,
  StepIdentityDob,
} from "./steps/StepIdentityAndFitnessAge";
import {
  StepBuildingPlan,
  StepNotifications,
} from "./steps/StepNotificationsAndLoading";
import StepLifestyleHabits from "./steps/StepLifestyleHabits";
import StepCreateAccount from "./steps/StepCreateAccount";

interface OnboardingFlowProps {
  onExitToHome: () => void;
  onLoginClick: () => void;
  onFinishOnboarding: (destination: "training-hub" | "free-workout" | "progress-tracker" | "nutrition") => void;
}

const slideVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 44 : -44,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -44 : 44,
    opacity: 0,
  }),
};

function isPricingPath(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.replace(/\/+$/, "") === "/start/pricing";
}

function getInitialStep(draft: OnboardingDraft): number {
  if (typeof window === "undefined") return draft.currentStep || 1;
  const pathname = window.location.pathname.replace(/\/+$/, "");
  if (/^\/start\/\d{1,2}$/.test(pathname)) {
    return parseStartStepFromPath(pathname);
  }
  return Math.max(1, Math.min(ONBOARDING_TOTAL_STEPS, draft.currentStep || 1));
}

export default function OnboardingFlow({
  onExitToHome,
  onLoginClick,
  onFinishOnboarding,
}: OnboardingFlowProps) {
  const { user } = useApp();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [draft, setDraft] = useState<OnboardingDraft>(() => loadOnboardingDraft());
  const [step, setStep] = useState<number>(() => getInitialStep(loadOnboardingDraft()));
  const [direction, setDirection] = useState<number>(1);
  const [bodySubStep, setBodySubStep] = useState<BodyRulerSubStep>("height");
  const [loadingReady, setLoadingReady] = useState<boolean>(false);
  const [authTriggeredSave, setAuthTriggeredSave] = useState<boolean>(false);
  const [showPricing, setShowPricing] = useState<boolean>(() => isPricingPath());
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveAttemptedForUid = useRef<string | null>(null);
  const isUnder18 = typeof draft.age === "number" && draft.age > 0 && draft.age < 18;

  // Save draft whenever it changes (until finalized and cleared)
  useEffect(() => {
    if (showPricing) return;
    saveOnboardingDraft({ ...draft, currentStep: step });
  }, [draft, step, showPricing]);

  // Reset loading state whenever entering step 17 (building plan)
  useEffect(() => {
    if (step === 17) {
      setLoadingReady(false);
    }
  }, [step]);

  // Ensure initial URL matches active step (preserves ?calibrate=1 query string)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (showPricing) {
      if (window.location.pathname.replace(/\/+$/, "") !== "/start/pricing") {
        window.history.replaceState({ view: "start", step: "pricing" }, "", "/start/pricing");
      }
      return;
    }
    const expectedPath = `/start/${step}`;
    if (window.location.pathname.replace(/\/+$/, "") !== expectedPath) {
      window.history.replaceState(
        { view: "start", step },
        "",
        `${expectedPath}${window.location.search || ""}`
      );
    }
    // Run only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Skip step 14 automatically if under 18 (handles refresh/direct URL too)
  useEffect(() => {
    if (!showPricing && step === 14 && isUnder18) {
      setStep(15);
      if (typeof window !== "undefined") {
        window.history.replaceState({ view: "start", step: 15 }, "", "/start/15");
      }
    }
  }, [step, isUnder18, showPricing]);

  // Keep calculated fitnessAge stored in draft for adults
  useEffect(() => {
    if (typeof draft.age === "number" && draft.age >= 18) {
      const est = calculateFitnessAgeEstimate(
        draft.age,
        draft.fitnessLevel,
        draft.daysPerWeek
      );
      if (draft.fitnessAge !== est.fitnessAge) {
        setDraft((prev) => ({ ...prev, fitnessAge: est.fitnessAge }));
      }
    } else if (draft.fitnessAge !== undefined) {
      setDraft((prev) => ({ ...prev, fitnessAge: undefined }));
    }
  }, [draft.age, draft.fitnessLevel, draft.daysPerWeek, draft.fitnessAge]);

  // Sync browser Back/Forward with step URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      const path = window.location.pathname.replace(/\/+$/, "");
      if (path === "/start/pricing") {
        setShowPricing(true);
        return;
      }
      if (path === "/start" || path.startsWith("/start/")) {
        setShowPricing(false);
        const target = parseStartStepFromPath(path);
        setDirection(target >= step ? 1 : -1);
        setStep(target);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [step]);

  const navigateToStep = useCallback((nextStep: number, dir: number) => {
    const clamped = Math.max(1, Math.min(ONBOARDING_TOTAL_STEPS, nextStep));
    setShowPricing(false);
    setDirection(dir);
    setStep(clamped);
    setDraft((prev) => ({
      ...prev,
      currentStep: clamped,
      highestStep: Math.max(prev.highestStep, clamped),
    }));
    if (typeof window !== "undefined") {
      const path = `/start/${clamped}`;
      if (window.location.pathname.replace(/\/+$/, "") !== path) {
        window.history.pushState({ view: "start", step: clamped }, "", path);
      }
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const openPricingScreen = useCallback(() => {
    setShowPricing(true);
    if (typeof window !== "undefined") {
      window.history.replaceState({ view: "start", step: "pricing" }, "", "/start/pricing");
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const runPersistAndProceed = useCallback(
    async (uid: string) => {
      setIsSaving(true);
      setSaveError(null);
      const res = await saveCompletedOnboardingDraft(uid, draft);
      setIsSaving(false);

      if (res.alreadyCompleted) {
        // Existing completed account: never overwrite profile, enter Training Hub directly
        onFinishOnboarding("training-hub");
        return;
      }

      if (!res.saved) {
        setSaveError(res.error || "Could not save your onboarding profile. Please try again.");
        return;
      }

      if (hasPaidAccess(user)) {
        onFinishOnboarding("training-hub");
        return;
      }

      openPricingScreen();
    },
    [draft, user, onFinishOnboarding, openPricingScreen]
  );

  // Trigger Firestore save as soon as user finishes Step 18 auth (or Step 17 when already signed in)
  useEffect(() => {
    if (showPricing || !user?.uid) return;
    const readyToSave =
      (step === 18 && (authTriggeredSave || Boolean(user.uid))) ||
      (step === 17 && loadingReady);

    if (!readyToSave) return;
    if (saveAttemptedForUid.current === user.uid) return;

    saveAttemptedForUid.current = user.uid;
    void runPersistAndProceed(user.uid);
  }, [showPricing, user?.uid, step, authTriggeredSave, loadingReady, runPersistAndProceed]);

  const updateDraft = useCallback((patch: Partial<OnboardingDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const currentStepDef = useMemo(
    () => ONBOARDING_STEPS.find((s) => s.id === step) || ONBOARDING_STEPS[0],
    [step]
  );

  // If user is already signed in, step 17 is skipped
  const maxInteractiveStep = user ? ONBOARDING_TOTAL_STEPS - 1 : ONBOARDING_TOTAL_STEPS;

  const isStepValid = useMemo(() => {
    if (step === 8) {
      if (bodySubStep === "height") return draft.heightCm >= 120 && draft.heightCm <= 230;
      if (bodySubStep === "weight") return draft.weightKg >= 30 && draft.weightKg <= 250;
      return currentStepDef.validate(draft);
    }
    if (step === 17) return loadingReady;
    return currentStepDef.validate(draft);
  }, [step, bodySubStep, currentStepDef, draft, loadingReady]);

  const handleBack = useCallback(() => {
    if (showPricing) return;
    if (step === 8) {
      if (bodySubStep === "target") {
        setDirection(-1);
        setBodySubStep("weight");
        return;
      }
      if (bodySubStep === "weight") {
        setDirection(-1);
        setBodySubStep("height");
        return;
      }
    }
    if (step === 15 && isUnder18) {
      navigateToStep(13, -1);
      return;
    }
    if (step > 1) {
      navigateToStep(step - 1, -1);
      return;
    }
    onExitToHome();
  }, [showPricing, step, bodySubStep, isUnder18, navigateToStep, onExitToHome]);

  // Android Capacitor hardware back support
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onHardwareBack = (e: Event) => {
      e.preventDefault?.();
      handleBack();
    };
    window.addEventListener("afh:hardware-back", onHardwareBack);
    return () => window.removeEventListener("afh:hardware-back", onHardwareBack);
  }, [handleBack]);

  const handleContinue = useCallback(() => {
    if (!isStepValid) return;

    if (step === 8) {
      if (bodySubStep === "height") {
        setDirection(1);
        setBodySubStep("weight");
        return;
      }
      if (bodySubStep === "weight") {
        setDirection(1);
        setBodySubStep("target");
        return;
      }
    }

    if (step === 13 && isUnder18) {
      navigateToStep(15, 1);
      return;
    }

    if (step < maxInteractiveStep) {
      if (step + 1 === 8) {
        setBodySubStep("height");
      }
      navigateToStep(step + 1, 1);
    }
  }, [isStepValid, step, bodySubStep, isUnder18, maxInteractiveStep, navigateToStep]);

  const handleLoadingReady = useCallback(() => {
    setLoadingReady(true);
    if (!user) {
      navigateToStep(18, 1);
    }
  }, [user, navigateToStep]);

  const handleContinueFreeFromPricing = useCallback(async () => {
    if (user?.uid) {
      await markOnboardingPricingSeen(user.uid);
    }
    onFinishOnboarding("training-hub");
  }, [user?.uid, onFinishOnboarding]);

  // Render dedicated post-signup pricing screen
  if (showPricing) {
    if (!user) {
      // Guest refreshed /start/pricing — gently send back to step 18
      return (
        <div className="min-h-[100dvh] w-full bg-[var(--bg)] text-[var(--fg)] flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-4">
            <h2 className="text-lg font-black text-[var(--fg)]">Create your account first</h2>
            <p className="text-sm text-[var(--fg-muted)]">
              Sign in or create an account to save your plan and view membership options.
            </p>
            <PrimaryContinueButton
              label="GO TO SIGN UP"
              onClick={() => navigateToStep(18, -1)}
            />
          </div>
        </div>
      );
    }

    return (
      <OnboardingPricingScreen
        onContinueFree={handleContinueFreeFromPricing}
        onPaymentSuccess={() => {
          void markOnboardingPricingSeen(user.uid);
        }}
      />
    );
  }

  const resolvedTrack = resolveOnboardingTrack(draft);
  const showProgress = step >= 2;
  const pct = currentStepDef.progressPct;
  const showFooterContinue = step !== 18 && step !== 17;
  const continueLabel =
    step === 8 && bodySubStep !== "target" ? "NEXT" : "CONTINUE";

  const stepHeading =
    step === 8
      ? bodySubStep === "height"
        ? "What's your height?"
        : bodySubStep === "weight"
          ? "What's your current weight?"
          : "What's your target weight?"
      : step === 12 && draft.trainingLocation
        ? "Which equipment do you have access to?"
        : currentStepDef.title;

  const stepSubtitle =
    step === 8
      ? bodySubStep === "target"
        ? "Pick a healthy goal weight that matches your focus."
        : "Slide the ruler to set your measurement."
      : step === 12 && draft.trainingLocation
        ? `Select what you have at ${draft.trainingLocation.toLowerCase()}.`
        : currentStepDef.subtitle;

  return (
    <div
      id="onboarding-flow-root"
      data-no-tab-swipe="true"
      className="min-h-[100dvh] w-full bg-[var(--bg)] text-[var(--fg)] flex flex-col"
    >
      {/* Top Bar: back arrow, MY PROFILE, and progress bar (from step 2) */}
      <header
        className="sticky top-0 z-30 w-full bg-[var(--bg)] border-b border-[var(--line)]/70"
        style={{ paddingTop: "var(--safe-top, env(safe-area-inset-top, 0px))" }}
      >
        <div className="max-w-lg mx-auto px-4 pt-2 pb-3 flex flex-col gap-2.5">
          <div className="grid grid-cols-[44px_1fr_44px] items-center">
            <button
              id="onboarding-back-btn"
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--fg)] hover:bg-[var(--surface)] active:scale-95 transition cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <h1 className="text-center text-xs font-black tracking-[0.18em] uppercase text-[var(--fg)]">
              MY PROFILE
            </h1>

            <div className="w-11 h-11 flex items-center justify-end text-[11px] font-bold text-[var(--fg-muted)] tabular-nums">
              {step}/{maxInteractiveStep}
            </div>
          </div>

          {showProgress && (
            <div className="space-y-1.5 px-1">
              <div className="h-2 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                />
              </div>
              <p className="text-center text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                Your plan is {pct}% personalized
              </p>
            </div>
          )}
        </div>
      </header>

      {/* Scrollable step content */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-5 pb-8 flex flex-col">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div
            key={step === 8 ? `8-${bodySubStep}` : String(step)}
            custom={direction}
            variants={prefersReducedMotion ? undefined : slideVariants}
            initial={prefersReducedMotion ? { opacity: 0 } : "enter"}
            animate={prefersReducedMotion ? { opacity: 1 } : "center"}
            exit={prefersReducedMotion ? { opacity: 0 } : "exit"}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.22, ease: "easeOut" }}
            className="flex-1 flex flex-col gap-5"
          >
            <div className="text-center space-y-1.5 px-1">
              <h2 className="text-[26px] sm:text-3xl font-black tracking-tight text-[var(--fg)] leading-[1.15] text-balance">
                {stepHeading}
              </h2>
              {stepSubtitle && (
                <p className="text-sm text-[var(--fg-muted)] leading-snug">
                  {stepSubtitle}
                </p>
              )}
            </div>

            {step === 1 && (
              <StepGender
                gender={draft.gender}
                onSelect={(gender) =>
                  updateDraft({
                    gender,
                    workoutTrack:
                      gender === "male"
                        ? "male"
                        : gender === "female"
                          ? "female"
                          : draft.workoutTrack,
                  })
                }
                onLoginClick={onLoginClick}
              />
            )}

            {step === 2 && (
              <StepGoal
                value={draft.goal}
                onChange={(goal) => updateDraft({ goal })}
              />
            )}

            {step === 3 && (
              <StepFitnessLevel
                value={draft.fitnessLevel}
                onChange={(fitnessLevel) => updateDraft({ fitnessLevel })}
              />
            )}

            {step === 4 && (
              <StepTargetZones
                gender={draft.gender}
                workoutTrack={resolvedTrack}
                selectedZones={draft.targetZones}
                onChangeZones={(targetZones) => updateDraft({ targetZones })}
                onChangeTrack={(workoutTrack) => updateDraft({ workoutTrack })}
              />
            )}

            {step === 5 && (
              <StepInjuries
                values={draft.injuries}
                onChange={(injuries) => updateDraft({ injuries })}
              />
            )}

            {step === 6 && (
              <StepSessionLength
                value={draft.sessionLength}
                onChange={(sessionLength) => updateDraft({ sessionLength })}
              />
            )}

            {step === 7 && <StepStrengthChart />}

            {step === 8 && (
              <StepBodyRulers
                draft={draft}
                subStep={bodySubStep}
                onChangeUnits={(units) => updateDraft({ units })}
                onChangeHeightCm={(heightCm) => updateDraft({ heightCm })}
                onChangeWeightKg={(weightKg) => updateDraft({ weightKg })}
                onChangeTargetWeightKg={(targetWeightKg) =>
                  updateDraft({ targetWeightKg })
                }
                onSelectSubStep={(nextSub) => {
                  const order: BodyRulerSubStep[] = ["height", "weight", "target"];
                  setDirection(order.indexOf(nextSub) >= order.indexOf(bodySubStep) ? 1 : -1);
                  setBodySubStep(nextSub);
                }}
              />
            )}

            {step === 9 && (
              <StepWater
                waterIntake={draft.waterIntake}
                waterReminders={draft.waterReminders}
                onChangeIntake={(waterIntake) => updateDraft({ waterIntake })}
                onChangeReminders={(waterReminders) => updateDraft({ waterReminders })}
              />
            )}

            {step === 10 && (
              <StepDiet
                value={draft.diet}
                onChange={(diet) => updateDraft({ diet })}
              />
            )}

            {step === 11 && (
              <StepSchedule
                daysPerWeek={draft.daysPerWeek}
                preferredTime={draft.preferredTime}
                onChangeDays={(daysPerWeek) => updateDraft({ daysPerWeek })}
                onChangeTime={(preferredTime) => updateDraft({ preferredTime })}
              />
            )}

            {step === 12 && (
              <StepLocationEquipment
                location={draft.trainingLocation}
                equipment={draft.equipment}
                noEquipment={draft.noEquipment}
                onSelectLocation={(trainingLocation) =>
                  updateDraft({
                    trainingLocation,
                    equipment:
                      trainingLocation === draft.trainingLocation ? draft.equipment : [],
                    noEquipment:
                      trainingLocation === draft.trainingLocation ? draft.noEquipment : false,
                  })
                }
                onToggleNoEquipment={() =>
                  updateDraft({
                    noEquipment: !draft.noEquipment,
                    equipment: [],
                  })
                }
                onToggleEquipment={(item) => {
                  const next = draft.equipment.includes(item)
                    ? draft.equipment.filter((x) => x !== item)
                    : [...draft.equipment, item];
                  updateDraft({
                    noEquipment: false,
                    equipment: next,
                  });
                }}
              />
            )}

            {step === 13 && (
              <StepIdentityDob
                name={draft.name}
                dateOfBirth={draft.dateOfBirth}
                onChangeName={(name) => updateDraft({ name })}
                onChangeDob={(dateOfBirth, age) => updateDraft({ dateOfBirth, age })}
              />
            )}

            {step === 14 && (
              <StepFitnessAge
                age={draft.age ?? 25}
                fitnessLevel={draft.fitnessLevel}
                daysPerWeek={draft.daysPerWeek}
              />
            )}

            {step === 15 && (
              <StepNotifications
                choice={draft.notificationsChoice}
                onChoose={(notificationsChoice) => updateDraft({ notificationsChoice })}
              />
            )}

            {step === 16 && (
              <StepLifestyleHabits
                value={draft.lifestyleHabits}
                onChange={(lifestyleHabits) => updateDraft({ lifestyleHabits })}
              />
            )}

            {step === 17 && (
              <StepBuildingPlan
                draft={draft}
                reducedMotion={prefersReducedMotion}
                onReady={handleLoadingReady}
              />
            )}

            {step === 18 && !user && (
              <StepCreateAccount
                defaultName={draft.name}
                marketingOptIn={Boolean(draft.marketingOptIn)}
                onChangeMarketingOptIn={(marketingOptIn) =>
                  updateDraft({ marketingOptIn })
                }
                onAuthComplete={() => setAuthTriggeredSave(true)}
              />
            )}

            {/* Saving state / Retry banner after signup or step 16 */}
            {(isSaving || saveError) && (
              <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 text-center space-y-3">
                {isSaving ? (
                  <>
                    <Loader2 className="w-7 h-7 animate-spin text-[var(--primary)] mx-auto" />
                    <p className="text-sm font-bold text-[var(--fg)]">
                      Saving your profile and nutrition targets...
                    </p>
                  </>
                ) : (
                  <>
                    <div className="w-11 h-11 rounded-2xl bg-[var(--danger)]/12 text-[var(--danger)] flex items-center justify-center mx-auto">
                      <AlertCircle className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-bold text-[var(--fg)]">
                      Could not finish saving
                    </p>
                    <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                      {saveError}
                    </p>
                    {user?.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          saveAttemptedForUid.current = user.uid;
                          void runPersistAndProceed(user.uid);
                        }}
                        className="min-h-[46px] px-5 rounded-2xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Retry Save</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Primary Action */}
      {showFooterContinue && (
        <footer
          className="sticky bottom-0 z-30 w-full bg-[var(--bg)] border-t border-[var(--line)]/70"
          style={{
            paddingBottom: "calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.875rem)",
          }}
        >
          <div className="max-w-lg mx-auto px-4 pt-3">
            <PrimaryContinueButton
              id="onboarding-continue-btn"
              label={continueLabel}
              disabled={!isStepValid}
              onClick={handleContinue}
            />
          </div>
        </footer>
      )}
    </div>
  );
}
