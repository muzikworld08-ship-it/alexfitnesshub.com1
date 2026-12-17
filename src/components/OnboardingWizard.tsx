import React, { useEffect, useMemo, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import {
  Activity,
  AlertCircle,
  AtSign,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  Dumbbell,
  Flame,
  Heart,
  HelpCircle,
  Ruler,
  Scale,
  Sparkles,
  Target,
  User,
  Utensils
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { db } from "../lib/firebase";
import type { NutritionGoalKey } from "../types";
import { NATURAL_STAPLE_FOODS } from "../utils/nutritionCalculator";
import {
  ACTIVITY_OPTIONS,
  calculateNutritionTargets,
  cmToFeetInches,
  computeAgeFromDob,
  feetInchesToCm,
  kgToLbs,
  lbsToKg,
  type ActivityLevelKey,
  type NutritionPaceKey
} from "../utils/nutritionTargets";
import { normalizeUsername, sanitizeUsernameInput, validateUsername } from "../utils/username";

type UnitSystem = "metric" | "imperial";
type AgeInputMode = "age" | "dob";

const GOAL_OPTIONS: Array<{
  key: NutritionGoalKey;
  fitnessGoalLabel: string;
  title: string;
  subtitle: string;
}> = [
  {
    key: "lose",
    fitnessGoalLabel: "Fat Loss",
    title: "Fat Loss & Waist Trim",
    subtitle: "Calorie deficit with high protein retention and metabolic conditioning"
  },
  {
    key: "maintain",
    fitnessGoalLabel: "Body Recomposition",
    title: "Maintain & Recompose",
    subtitle: "Maintenance calories to build firmness, stamina, and steady strength"
  },
  {
    key: "gain",
    fitnessGoalLabel: "Muscle Gain",
    title: "Build Muscle & Strength",
    subtitle: "Controlled calorie surplus focused on lean mass and progressive overload"
  }
];

const PACE_OPTIONS: Array<{
  key: NutritionPaceKey;
  label: string;
  loseHint: string;
  gainHint: string;
  maintainHint: string;
}> = [
  {
    key: "gentle",
    label: "Gentle",
    loseHint: "-250 kcal/day · Easy adherence",
    gainHint: "+200 kcal/day · Ultra-lean gain",
    maintainHint: "0 kcal/day · Subtle recomposition"
  },
  {
    key: "steady",
    label: "Steady",
    loseHint: "-500 kcal/day · ~0.45 kg/wk",
    gainHint: "+300 kcal/day · Clean muscle focus",
    maintainHint: "0 kcal/day · Balanced maintenance"
  },
  {
    key: "focused",
    label: "Focused",
    loseHint: "-750 kcal/day · Faster fat loss",
    gainHint: "+450 kcal/day · Maximum growth",
    maintainHint: "0 kcal/day · Performance fueling"
  }
];

const EQUIPMENT_OPTIONS = [
  { value: "Bodyweight Only", label: "Bodyweight Only", desc: "Zero gear needed" },
  { value: "Resistance Bands", label: "Resistance Bands", desc: "Light home resistance" },
  { value: "Dumbbells Only", label: "Dumbbells & Bench", desc: "Home free-weight setup" },
  { value: "Full Gym", label: "Full Commercial Gym", desc: "Barbells, cables & machines" }
];

const EXPERIENCE_OPTIONS = [
  { value: "Beginner", label: "Beginner", desc: "New or returning (< 1 year)" },
  { value: "Intermediate", label: "Intermediate", desc: "Consistent 1–3 years" },
  { value: "Advanced", label: "Advanced", desc: "Structured lifting 3+ years" }
];

const DIETARY_OPTIONS = [
  "Nigerian/African",
  "Standard Mixed",
  "High Protein",
  "Low-Carb / Keto",
  "Vegetarian",
  "Vegan"
];

export default function OnboardingWizard() {
  const { user, completeOnboarding, replaceView } = useApp();
  const [step, setStep] = useState(1);
  const totalSteps = 6;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // Page 1: Username, Gender, Age / DOB
  const [username, setUsername] = useState<string>(() =>
    user?.username ? sanitizeUsernameInput(user.username) : ""
  );
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >(() => (user?.username && !validateUsername(user.username) ? "available" : "idle"));
  const [usernameMessage, setUsernameMessage] = useState<string>("");
  const [gender, setGender] = useState<"" | "Male" | "Female" | "Non-Binary">("");
  const [ageMode, setAgeMode] = useState<AgeInputMode>("age");
  const [ageInput, setAgeInput] = useState<string>("");
  const [dobInput, setDobInput] = useState<string>("");

  // Page 2: Body measurements (no pre-filled defaults)
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("metric");
  const [heightCmInput, setHeightCmInput] = useState<string>("");
  const [heightFtInput, setHeightFtInput] = useState<string>("");
  const [heightInInput, setHeightInInput] = useState<string>("");
  const [weightInput, setWeightInput] = useState<string>("");
  const [targetWeightInput, setTargetWeightInput] = useState<string>("");

  // Page 3: Goal, Pace & Training setup
  const [goal, setGoal] = useState<NutritionGoalKey | "">("");
  const [pace, setPace] = useState<NutritionPaceKey | "">("");
  const [trainingLocation, setTrainingLocation] = useState<"Home" | "Gym" | "">("");
  const [availableEquipment, setAvailableEquipment] = useState<string>("");

  // Page 4: Activity level, sessions/week & experience
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey | "">("");
  const [availableDays, setAvailableDays] = useState<number | null>(null);
  const [workoutExperience, setWorkoutExperience] = useState<string>("");
  const [healthRestrictions, setHealthRestrictions] = useState<string>("");

  // Page 5: Natural foods, meals/day & diet preference
  const [stapleFoods, setStapleFoods] = useState<string[]>([]);
  const [mealsPerDay, setMealsPerDay] = useState<number | null>(null);
  const [dietaryPreference, setDietaryPreference] = useState<string>("");
  const [foodAllergies, setFoodAllergies] = useState<string>("");

  // Page 6 UI state
  const [showEquation, setShowEquation] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>("");

  // Live Firestore username uniqueness validation
  useEffect(() => {
    const clean = sanitizeUsernameInput(username).trim();
    if (!clean) {
      setUsernameStatus("idle");
      setUsernameMessage("");
      return;
    }

    const formatErr = validateUsername(clean);
    if (formatErr) {
      setUsernameStatus("invalid");
      setUsernameMessage(formatErr);
      return;
    }

    const lower = normalizeUsername(clean);
    if (user?.username && normalizeUsername(user.username) === lower) {
      setUsernameStatus("available");
      setUsernameMessage(`@${clean} is yours.`);
      return;
    }

    if (!db) {
      setUsernameStatus("available");
      setUsernameMessage(`@${clean} looks good.`);
      return;
    }

    let cancelled = false;
    setUsernameStatus("checking");
    setUsernameMessage("Checking availability...");

    const timer = window.setTimeout(async () => {
      try {
        const snap = await getDoc(doc(db, "usernames", lower));
        if (cancelled) return;
        if (!snap.exists()) {
          setUsernameStatus("available");
          setUsernameMessage(`@${clean} is available.`);
          return;
        }
        const ownerUid = snap.data()?.uid;
        if (ownerUid && user?.uid && ownerUid === user.uid) {
          setUsernameStatus("available");
          setUsernameMessage(`@${clean} is reserved for your account.`);
        } else {
          setUsernameStatus("taken");
          setUsernameMessage(`@${clean} is already taken. Try another handle.`);
        }
      } catch {
        if (cancelled) return;
        // If rules/offline temporarily block lookup, allow valid format and reserve on submit
        setUsernameStatus("available");
        setUsernameMessage(`@${clean} ready to claim.`);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, user?.uid, user?.username]);

  // Derived numeric metrics
  const resolvedAge = useMemo<number | null>(() => {
    if (ageMode === "dob") {
      return computeAgeFromDob(dobInput);
    }
    if (!ageInput.trim()) return null;
    const parsed = Math.floor(Number(ageInput));
    if (!Number.isFinite(parsed) || parsed < 12 || parsed > 100) return null;
    return parsed;
  }, [ageMode, ageInput, dobInput]);

  const resolvedHeightCm = useMemo<number | null>(() => {
    if (unitSystem === "metric") {
      if (!heightCmInput.trim()) return null;
      const val = Number(heightCmInput);
      if (!Number.isFinite(val) || val < 120 || val > 230) return null;
      return Math.round(val * 10) / 10;
    }
    if (!heightFtInput.trim()) return null;
    const ft = Math.floor(Number(heightFtInput));
    const inches = heightInInput.trim() ? Number(heightInInput) : 0;
    if (!Number.isFinite(ft) || !Number.isFinite(inches) || inches < 0 || inches >= 12) {
      return null;
    }
    const cm = feetInchesToCm(ft, inches);
    if (cm < 120 || cm > 230) return null;
    return cm;
  }, [unitSystem, heightCmInput, heightFtInput, heightInInput]);

  const resolvedWeightKg = useMemo<number | null>(() => {
    if (!weightInput.trim()) return null;
    const raw = Number(weightInput);
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const kg = unitSystem === "metric" ? raw : lbsToKg(raw);
    if (kg < 30 || kg > 250) return null;
    return Math.round(kg * 10) / 10;
  }, [unitSystem, weightInput]);

  const resolvedTargetWeightKg = useMemo<number | null>(() => {
    if (!targetWeightInput.trim()) return null;
    const raw = Number(targetWeightInput);
    if (!Number.isFinite(raw) || raw <= 0) return null;
    const kg = unitSystem === "metric" ? raw : lbsToKg(raw);
    if (kg < 30 || kg > 250) return null;
    return Math.round(kg * 10) / 10;
  }, [unitSystem, targetWeightInput]);

  // Unit switch preserves any entered valid numbers without fabricating defaults
  const handleUnitSwitch = (nextUnit: UnitSystem) => {
    if (nextUnit === unitSystem) return;
    if (nextUnit === "imperial") {
      if (heightCmInput.trim()) {
        const cm = Number(heightCmInput);
        if (Number.isFinite(cm) && cm >= 100 && cm <= 250) {
          const { feet, inches } = cmToFeetInches(cm);
          setHeightFtInput(String(feet));
          setHeightInInput(String(inches));
        }
      }
      if (weightInput.trim()) {
        const kg = Number(weightInput);
        if (Number.isFinite(kg) && kg > 0) setWeightInput(String(kgToLbs(kg)));
      }
      if (targetWeightInput.trim()) {
        const kg = Number(targetWeightInput);
        if (Number.isFinite(kg) && kg > 0) setTargetWeightInput(String(kgToLbs(kg)));
      }
    } else {
      if (heightFtInput.trim()) {
        const ft = Number(heightFtInput);
        const inc = heightInInput.trim() ? Number(heightInInput) : 0;
        if (Number.isFinite(ft) && Number.isFinite(inc)) {
          setHeightCmInput(String(feetInchesToCm(ft, inc)));
        }
      }
      if (weightInput.trim()) {
        const lbs = Number(weightInput);
        if (Number.isFinite(lbs) && lbs > 0) setWeightInput(String(lbsToKg(lbs)));
      }
      if (targetWeightInput.trim()) {
        const lbs = Number(targetWeightInput);
        if (Number.isFinite(lbs) && lbs > 0) setTargetWeightInput(String(lbsToKg(lbs)));
      }
    }
    setUnitSystem(nextUnit);
  };

  const toggleStapleFood = (foodId: string) => {
    setStapleFoods((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [...prev, foodId]
    );
  };

  const selectedGoalMeta = useMemo(
    () => GOAL_OPTIONS.find((g) => g.key === goal) || null,
    [goal]
  );

  // Page validation — strictly prevents empty or invalid progression
  const isPageValid = (pageNum: number): boolean => {
    if (pageNum === 1) {
      const usernameOk =
        !validateUsername(username) &&
        usernameStatus !== "taken" &&
        usernameStatus !== "checking" &&
        usernameStatus !== "invalid";
      return Boolean(usernameOk && gender && resolvedAge !== null);
    }
    if (pageNum === 2) {
      return (
        resolvedHeightCm !== null &&
        resolvedWeightKg !== null &&
        resolvedTargetWeightKg !== null
      );
    }
    if (pageNum === 3) {
      return Boolean(goal && pace && trainingLocation && availableEquipment);
    }
    if (pageNum === 4) {
      return Boolean(activityLevel && availableDays !== null && workoutExperience);
    }
    if (pageNum === 5) {
      return Boolean(stapleFoods.length >= 1 && mealsPerDay !== null && dietaryPreference);
    }
    if (pageNum === 6) {
      return calculatedTargets !== null;
    }
    return false;
  };

  const calculatedTargets = useMemo(() => {
    if (
      resolvedWeightKg === null ||
      resolvedHeightCm === null ||
      resolvedAge === null ||
      !gender ||
      !activityLevel ||
      !goal ||
      !pace
    ) {
      return null;
    }
    return calculateNutritionTargets({
      weightKg: resolvedWeightKg,
      heightCm: resolvedHeightCm,
      age: resolvedAge,
      dateOfBirth: ageMode === "dob" ? dobInput : undefined,
      gender,
      activityLevel,
      goal,
      fitnessGoals: selectedGoalMeta?.fitnessGoalLabel,
      pace,
      stapleFoods,
      mealsPerDay: mealsPerDay ?? 3
    });
  }, [
    resolvedWeightKg,
    resolvedHeightCm,
    resolvedAge,
    ageMode,
    dobInput,
    gender,
    activityLevel,
    goal,
    pace,
    selectedGoalMeta,
    stapleFoods,
    mealsPerDay
  ]);

  const handleNext = () => {
    if (!isPageValid(step)) return;
    if (step < totalSteps) {
      setStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep((prev) => prev - 1);
    }
  };

  const handleFinish = async () => {
    if (!calculatedTargets || resolvedWeightKg === null || resolvedHeightCm === null || resolvedAge === null || !goal || !pace) {
      return;
    }
    setSubmitError("");
    setSaving(true);
    const cleanUsername = sanitizeUsernameInput(username).trim();
    try {
      try {
        localStorage.setItem("fit_athlete_fitness_level", workoutExperience.toLowerCase());
        localStorage.setItem("fit_user_fitness_level", workoutExperience.toLowerCase());
        localStorage.setItem("fit_onboarding_completed_any", "true");
        if (user?.uid) {
          localStorage.setItem(`fit_onboarding_completed_${user.uid}`, "true");
        }
      } catch {
        // Ignore restricted storage mode
      }

      await completeOnboarding({
        username: cleanUsername,
        usernameLower: normalizeUsername(cleanUsername),
        gender,
        age: resolvedAge,
        dateOfBirth: ageMode === "dob" && dobInput ? dobInput : undefined,
        weight: resolvedWeightKg,
        targetWeight: resolvedTargetWeightKg ?? undefined,
        height: resolvedHeightCm,
        fitnessGoals: selectedGoalMeta?.fitnessGoalLabel || "Body Recomposition",
        goalPace: pace,
        activityLevel,
        workoutExperience,
        fitnessLevel: workoutExperience as "Beginner" | "Intermediate" | "Advanced",
        availableDays: availableDays ?? 4,
        trainingLocation: (trainingLocation || "Home") as "Home" | "Gym",
        availableEquipment,
        healthRestrictions: healthRestrictions.trim() || "None",
        dietaryPreference,
        foodAllergies: foodAllergies.trim() || "None",
        onboardingCompleted: true,
        onboarded: true,
        nutritionProfile: calculatedTargets
      });
      replaceView("challenges");
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Could not save your profile right now. Please try again.";
      setSubmitError(msg);
    } finally {
      setSaving(false);
    }
  };

  const progressPercent = (step / totalSteps) * 100;
  const pageValid = isPageValid(step);

  return (
    <div className="min-h-screen bg-transparent text-[#171717] dark:text-white flex flex-col justify-center items-center px-3 sm:px-4 py-6">
      <div
        id="onboarding_wizard_container"
        className="max-w-xl w-full bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-8 shadow-xl dark:shadow-2xl relative overflow-hidden"
      >
        {/* Header & Progress Bar */}
        <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Dumbbell className="w-5 h-5 text-[#E53935]" />
            <span className="text-xs sm:text-sm font-black text-[#171717] dark:text-white uppercase font-mono tracking-wider">
              ALEXFITNESSHUB SETUP
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#F4D06F]">
            STEP {step} OF {totalSteps}
          </span>
        </div>

        <div className="w-full h-1.5 bg-[#EAEAEA] dark:bg-[#18181D] rounded-full mb-6 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#E53935] to-[#D4AF37] rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Step Body */}
        <div className="min-h-[340px]">
          {/* PAGE 1: USERNAME, GENDER, AGE OR DOB */}
          {step === 1 && (
            <div id="onboarding_step_1" className="space-y-5 text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                  <User className="w-5 h-5 text-[#E53935]" /> Athlete Identity &amp; Age
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Pick your handle and baseline info so we can calculate your true daily energy needs.
                </p>
              </div>

              {/* Username */}
              <div>
                <label
                  htmlFor="onboarding-username-input"
                  className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5"
                >
                  Username (Unique Handle)
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-[#E53935] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="onboarding-username-input"
                    type="text"
                    value={username}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={20}
                    placeholder="e.g. alex_lifts"
                    onChange={(e) => setUsername(sanitizeUsernameInput(e.target.value))}
                    className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl text-sm font-semibold bg-[#F7F7F7] dark:bg-[#18181D] border focus:outline-none ${
                      usernameStatus === "taken" || usernameStatus === "invalid"
                        ? "border-rose-500"
                        : usernameStatus === "available"
                          ? "border-emerald-500/80"
                          : "border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935]"
                    }`}
                  />
                </div>
                {usernameMessage && (
                  <p
                    className={`mt-1 text-[11px] font-semibold ${
                      usernameStatus === "taken" || usernameStatus === "invalid"
                        ? "text-rose-500"
                        : usernameStatus === "checking"
                          ? "text-neutral-400"
                          : "text-emerald-500"
                    }`}
                  >
                    {usernameMessage}
                  </p>
                )}
              </div>

              {/* Gender */}
              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                  Biological Sex / Gender
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Male", "Female", "Non-Binary"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setGender(opt)}
                      className={`min-h-[44px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                        gender === opt
                          ? "bg-[#E53935] text-white border-[#E53935]"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Age or DOB */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                    {ageMode === "age" ? "Age (12–100 years)" : "Date of Birth"}
                  </label>
                  <button
                    type="button"
                    onClick={() => setAgeMode((prev) => (prev === "age" ? "dob" : "age"))}
                    className="text-[11px] font-bold text-[#E53935] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    {ageMode === "age" ? "Use Date of Birth instead" : "Enter Age directly"}
                  </button>
                </div>

                {ageMode === "age" ? (
                  <input
                    id="onboarding-age-input"
                    type="number"
                    inputMode="numeric"
                    min={12}
                    max={100}
                    value={ageInput}
                    placeholder="Enter your age (e.g. 28)"
                    onChange={(e) => setAgeInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                ) : (
                  <div className="space-y-1.5">
                    <input
                      id="onboarding-dob-input"
                      type="date"
                      value={dobInput}
                      onChange={(e) => setDobInput(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                    />
                    {dobInput && (
                      <p
                        className={`text-[11px] font-semibold ${
                          resolvedAge !== null ? "text-emerald-500" : "text-rose-500"
                        }`}
                      >
                        {resolvedAge !== null
                          ? `Calculated age: ${resolvedAge} years`
                          : "Please select a valid birth date (ages 12–100)."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAGE 2: MEASUREMENTS (METRIC OR IMPERIAL) */}
          {step === 2 && (
            <div id="onboarding_step_2" className="space-y-5 text-left">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                    <Scale className="w-5 h-5 text-[#E53935]" /> Body Measurements
                  </h2>
                  <p className="text-xs text-[#555555] dark:text-neutral-400">
                    Enter your actual height and weights. Zero numbers are pre-filled.
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-[#F0F0F0] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch("metric")}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      unitSystem === "metric"
                        ? "bg-[#E53935] text-white"
                        : "text-[#555555] dark:text-neutral-400"
                    }`}
                  >
                    cm / kg
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnitSwitch("imperial")}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      unitSystem === "imperial"
                        ? "bg-[#E53935] text-white"
                        : "text-[#555555] dark:text-neutral-400"
                    }`}
                  >
                    ft+in / lbs
                  </button>
                </div>
              </div>

              {/* Height */}
              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <Ruler className="w-3.5 h-3.5 text-[#D4AF37]" />
                  {unitSystem === "metric" ? "Height (120–230 cm)" : "Height (Feet & Inches)"}
                </label>
                {unitSystem === "metric" ? (
                  <input
                    id="onboarding-height-input"
                    type="number"
                    inputMode="decimal"
                    min={120}
                    max={230}
                    value={heightCmInput}
                    placeholder="e.g. 176"
                    onChange={(e) => setHeightCmInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={3}
                      max={7}
                      value={heightFtInput}
                      placeholder="Feet (e.g. 5)"
                      onChange={(e) => setHeightFtInput(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={11}
                      value={heightInInput}
                      placeholder="Inches (0–11)"
                      onChange={(e) => setHeightInInput(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                    />
                  </div>
                )}
                {(heightCmInput || heightFtInput) && resolvedHeightCm === null && (
                  <p className="mt-1 text-[11px] text-rose-500 font-semibold">
                    Height must be between 120 cm and 230 cm (3&apos;11&quot; – 7&apos;6&quot;).
                  </p>
                )}
              </div>

              {/* Current & Target Weight */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="onboarding-weight-input"
                    className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5"
                  >
                    Current Weight ({unitSystem === "metric" ? "30–250 kg" : "66–551 lbs"})
                  </label>
                  <input
                    id="onboarding-weight-input"
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={weightInput}
                    placeholder={unitSystem === "metric" ? "e.g. 82" : "e.g. 180"}
                    onChange={(e) => setWeightInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                  {weightInput && resolvedWeightKg === null && (
                    <p className="mt-1 text-[11px] text-rose-500 font-semibold">
                      Must equal 30–250 kg.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="onboarding-target-weight-input"
                    className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5"
                  >
                    Target Weight ({unitSystem === "metric" ? "kg" : "lbs"})
                  </label>
                  <input
                    id="onboarding-target-weight-input"
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={targetWeightInput}
                    placeholder={unitSystem === "metric" ? "e.g. 74" : "e.g. 163"}
                    onChange={(e) => setTargetWeightInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl text-sm font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                  {targetWeightInput && resolvedTargetWeightKg === null && (
                    <p className="mt-1 text-[11px] text-rose-500 font-semibold">
                      Must equal 30–250 kg.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PAGE 3: GOAL, PACE & TRAINING GEAR */}
          {step === 3 && (
            <div id="onboarding_step_3" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                  <Target className="w-5 h-5 text-[#E53935]" /> Goal, Pace &amp; Setup
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Sets your calorie deficit/surplus and matches routines to your training environment.
                </p>
              </div>

              {/* Goal */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                  Primary Goal
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {GOAL_OPTIONS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setGoal(item.key)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        goal === item.key
                          ? "border-[#E53935] bg-[#E53935]/12 text-[#171717] dark:text-white ring-1 ring-[#E53935]"
                          : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                      }`}
                    >
                      <div className="text-xs font-black">{item.title}</div>
                      <div className="text-[10px] text-[#555555] dark:text-neutral-400 mt-0.5 leading-snug">
                        {item.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Pace */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                  Target Pace
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PACE_OPTIONS.map((p) => {
                    const hint =
                      goal === "gain"
                        ? p.gainHint
                        : goal === "maintain"
                          ? p.maintainHint
                          : p.loseHint;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setPace(p.key)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          pace === p.key
                            ? "border-[#E53935] bg-[#E53935]/12 ring-1 ring-[#E53935]"
                            : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D]"
                        }`}
                      >
                        <div className="text-xs font-black">{p.label}</div>
                        <div className="text-[10px] text-[#555555] dark:text-neutral-400 mt-0.5">
                          {hint}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Location & Equipment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Training Location
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["Home", "Gym"] as const).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setTrainingLocation(loc)}
                        className={`min-h-[42px] rounded-xl text-xs font-bold border cursor-pointer ${
                          trainingLocation === loc
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#D4D4D4] dark:border-neutral-800"
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Equipment
                  </label>
                  <select
                    value={availableEquipment}
                    onChange={(e) => setAvailableEquipment(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl text-xs font-bold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  >
                    <option value="">Select equipment...</option>
                    {EQUIPMENT_OPTIONS.map((eq) => (
                      <option key={eq.value} value={eq.value}>
                        {eq.label} ({eq.desc})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 4: ACTIVITY LEVEL, SCHEDULE & EXPERIENCE */}
          {step === 4 && (
            <div id="onboarding_step_4" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                  <Activity className="w-5 h-5 text-[#E53935]" /> Activity &amp; Training Rhythm
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Determines your TDEE multiplier and weekly workout workload.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                  Daily Activity Level
                </label>
                <div className="space-y-1.5">
                  {ACTIVITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setActivityLevel(opt.key)}
                      className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                        activityLevel === opt.key
                          ? "border-[#E53935] bg-[#E53935]/12 ring-1 ring-[#E53935]"
                          : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-black">{opt.label}</div>
                        <div className="text-[11px] text-[#555555] dark:text-neutral-400 truncate">
                          {opt.description}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shrink-0">
                        ×{opt.multiplier}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Workouts Per Week
                  </label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[2, 3, 4, 5, 6].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setAvailableDays(days)}
                        className={`min-h-[40px] rounded-xl text-xs font-black border cursor-pointer ${
                          availableDays === days
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#D4D4D4] dark:border-neutral-800"
                        }`}
                      >
                        {days}d
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Experience Level
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {EXPERIENCE_OPTIONS.map((exp) => (
                      <button
                        key={exp.value}
                        type="button"
                        onClick={() => setWorkoutExperience(exp.value)}
                        className={`min-h-[40px] px-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                          workoutExperience === exp.value
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#D4D4D4] dark:border-neutral-800"
                        }`}
                      >
                        {exp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                  Injuries or Movement Limits (Optional)
                </label>
                <input
                  type="text"
                  value={healthRestrictions}
                  onChange={(e) => setHealthRestrictions(e.target.value)}
                  placeholder="Optional — e.g. knee sensitivity, shoulder mobility"
                  className="w-full min-h-[42px] px-3.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* PAGE 5: STAPLE FOODS, MEALS/DAY & DIET PREFERENCE */}
          {step === 5 && (
            <div id="onboarding_step_5" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                  <Heart className="w-5 h-5 text-[#E53935]" /> Foods &amp; Meal Pattern
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Pick the natural whole foods you eat regularly and how many meals you prefer daily.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                    Favorite Staple Foods (Pick at least 1)
                  </label>
                  <span className="text-[11px] font-mono font-bold text-[#E53935]">
                    {stapleFoods.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {NATURAL_STAPLE_FOODS.map((food) => {
                    const active = stapleFoods.includes(food.id);
                    return (
                      <button
                        key={food.id}
                        type="button"
                        onClick={() => toggleStapleFood(food.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                          active
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                        }`}
                      >
                        {food.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Meals Per Day
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[2, 3, 4, 5].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setMealsPerDay(count)}
                        className={`min-h-[42px] rounded-xl text-xs font-black border cursor-pointer ${
                          mealsPerDay === count
                            ? "bg-[#E53935] text-white border-[#E53935]"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#D4D4D4] dark:border-neutral-800"
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Dietary Preference
                  </label>
                  <select
                    value={dietaryPreference}
                    onChange={(e) => setDietaryPreference(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl text-xs font-bold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  >
                    <option value="">Select diet style...</option>
                    {DIETARY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                  Allergies / Food Restrictions (Optional)
                </label>
                <input
                  type="text"
                  value={foodAllergies}
                  onChange={(e) => setFoodAllergies(e.target.value)}
                  placeholder="Optional — e.g. peanuts, shellfish, dairy"
                  className="w-full min-h-[42px] px-3.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* PAGE 6: CALCULATED SUMMARY & EQUATION TRANSPARENCY */}
          {step === 6 && calculatedTargets && (
            <div id="onboarding_step_6" className="space-y-4 text-left">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2 className="text-lg font-black uppercase tracking-tight flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[#D4AF37]" /> Your Daily Targets
                  </h2>
                  <p className="text-xs text-[#555555] dark:text-neutral-400">
                    Tailored from your exact biometrics for @{sanitizeUsernameInput(username)}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-3 py-1.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-700 text-[11px] font-bold hover:border-[#E53935] cursor-pointer"
                >
                  Edit Answers
                </button>
              </div>

              {/* Main Calorie Hero */}
              <div className="p-4 rounded-2xl bg-[#151519] text-white border border-[#E53935]/35 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#F4D06F] flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-[#E53935]" /> Daily Calorie Target
                  </span>
                  <div className="text-3xl font-black font-mono text-white mt-0.5 tabular-nums">
                    {calculatedTargets.calorieTarget.toLocaleString()} kcal
                  </div>
                </div>
                <div className="flex gap-4 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-neutral-400 block">BMR</span>
                    <strong>{calculatedTargets.bmr} kcal</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-400 block">TDEE</span>
                    <strong>{calculatedTargets.tdee} kcal</strong>
                  </div>
                </div>
              </div>

              {/* Macro & Hydration Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                  <span className="text-[10px] font-mono uppercase text-[#E53935] font-bold block">
                    Protein
                  </span>
                  <strong className="text-base font-mono font-black">
                    {calculatedTargets.proteinTargetG}g
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                  <span className="text-[10px] font-mono uppercase text-[#8A6D12] dark:text-[#F4D06F] font-bold block">
                    Carbs
                  </span>
                  <strong className="text-base font-mono font-black">
                    {calculatedTargets.carbsTargetG}g
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                  <span className="text-[10px] font-mono uppercase text-sky-500 font-bold block">
                    Fats
                  </span>
                  <strong className="text-base font-mono font-black">
                    {calculatedTargets.fatTargetG}g
                  </strong>
                </div>
                <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                  <span className="text-[10px] font-mono uppercase text-cyan-500 font-bold flex items-center gap-1">
                    <Droplets className="w-3 h-3" /> Water
                  </span>
                  <strong className="text-sm font-mono font-black">
                    {calculatedTargets.waterTargetMl} ml
                  </strong>
                  <span className="block text-[10px] text-[#555555] dark:text-neutral-400">
                    {calculatedTargets.waterTargetGlasses} glasses
                  </span>
                </div>
              </div>

              {/* Compact Profile Recap */}
              <div
                id="summary_metrics_box"
                className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5 text-xs"
              >
                <div className="flex justify-between gap-2">
                  <span className="text-[#555555] dark:text-neutral-400 flex items-center gap-1">
                    <Compass className="w-3.5 h-3.5 text-[#E53935]" /> Training Plan
                  </span>
                  <strong className="text-right">
                    {availableDays}d/wk · {trainingLocation} ({availableEquipment})
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#555555] dark:text-neutral-400 flex items-center gap-1">
                    <Utensils className="w-3.5 h-3.5 text-[#D4AF37]" /> Meals &amp; Diet
                  </span>
                  <strong className="text-right">
                    {mealsPerDay} meals/day · {dietaryPreference}
                  </strong>
                </div>
              </div>

              {/* Expandable "How we calculated this" */}
              <div className="rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowEquation((prev) => !prev)}
                  className="w-full px-4 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] flex items-center justify-between text-xs font-bold cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-[#E53935]" />
                    How we calculated this
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${showEquation ? "rotate-180" : ""}`}
                  />
                </button>
                {showEquation && (
                  <div className="px-4 py-3 text-[11px] leading-relaxed font-mono text-[#444444] dark:text-neutral-300 bg-white dark:bg-[#121216] border-t border-[#E5E5E5] dark:border-neutral-800">
                    {calculatedTargets.equationSummary}
                  </div>
                )}
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-500 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="flex gap-3 mt-6 pt-5 border-t border-[#E5E5E5] dark:border-neutral-800">
          {step > 1 && (
            <button
              id="onboarding_btn_back"
              type="button"
              onClick={handleBack}
              disabled={saving}
              className="min-h-[44px] py-2.5 px-4 border border-[#D4D4D4] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold font-mono uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ChevronLeft className="w-4 h-4" />
              BACK
            </button>
          )}

          {step < totalSteps ? (
            <button
              id="onboarding_btn_next"
              type="button"
              onClick={handleNext}
              disabled={!pageValid}
              className="flex-1 min-h-[44px] py-2.5 bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              NEXT
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              id="onboarding_btn_submit"
              type="button"
              onClick={handleFinish}
              disabled={saving || !pageValid}
              className="flex-1 min-h-[44px] py-2.5 bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span>{saving ? "SAVING BLUEPRINT..." : "FINISH & START TRAINING"}</span>
              <CheckCircle2 className="w-4 h-4 text-[#F4D06F]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
