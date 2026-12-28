import React, { useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import {
  Activity,
  AlertCircle,
  AtSign,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  HelpCircle,
  Ruler,
  Scale,
  Sparkles,
  Target,
  Trash2,
  User,
  Utensils
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { db } from "../lib/firebase";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import { compressAvatarToJpeg, type CompressedAvatarResult } from "../utils/avatarUpload";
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
import { getPostOnboardingDestination } from "../utils/accessControl";
import { saveOnboardingStep } from "../services/onboardingService";
import { CORE_PROGRAM_CATALOG_UI, normalizeProgramCatalogKey } from "../constants/programCatalog";
import { recommendTrainingForUser } from "../utils/trainingRecommendationEngine";
import StepLifestyleHabits from "./onboarding/steps/StepLifestyleHabits";
import {
  EMPTY_LIFESTYLE_HABITS,
  isLifestyleHabitsComplete,
  normalizeLifestyleHabits,
  type LifestyleHabits,
} from "../constants/lifestyleHabits";

type UnitSystem = "metric" | "imperial";
type AgeInputMode = "age" | "dob";
type AchievementOptionId =
  | "lose_fat"
  | "build_muscle"
  | "maintain"
  | "endurance_cardio"
  | "posture"
  | "general_health";
type CardioPreference = "run" | "walk" | "ride" | "none";

const ACHIEVEMENT_OPTIONS: Array<{
  id: AchievementOptionId;
  goalKey: NutritionGoalKey;
  fitnessGoalLabel: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: "lose_fat",
    goalKey: "lose",
    fitnessGoalLabel: "Lose Fat",
    title: "Lose Fat",
    subtitle: "Controlled calorie deficit (-500 kcal at steady) with high protein"
  },
  {
    id: "build_muscle",
    goalKey: "gain",
    fitnessGoalLabel: "Build Muscle",
    title: "Build Muscle",
    subtitle: "Controlled surplus (+300 kcal at steady) for lean strength & size"
  },
  {
    id: "maintain",
    goalKey: "maintain",
    fitnessGoalLabel: "Maintain",
    title: "Maintain",
    subtitle: "Maintenance calories to hold weight while tightening body composition"
  },
  {
    id: "endurance_cardio",
    goalKey: "maintain",
    fitnessGoalLabel: "Endurance & Cardio",
    title: "Endurance & Cardio",
    subtitle: "Maintenance energy fueling stamina, pace & aerobic recovery"
  },
  {
    id: "posture",
    goalKey: "maintain",
    fitnessGoalLabel: "Posture",
    title: "Posture",
    subtitle: "Balanced fueling paired with spinal alignment & core control"
  },
  {
    id: "general_health",
    goalKey: "maintain",
    fitnessGoalLabel: "General Health",
    title: "General Health",
    subtitle: "Sustainable daily habits for energy, mobility & longevity"
  }
];

const PACE_OPTIONS: Array<{
  key: Extract<NutritionPaceKey, "slow" | "steady" | "fast">;
  label: string;
  loseHint: string;
  gainHint: string;
  maintainHint: string;
}> = [
  {
    key: "slow",
    label: "Slow",
    loseHint: "-250 kcal/day · Gentle pace",
    gainHint: "+200 kcal/day · Ultra-lean gain",
    maintainHint: "0 kcal/day · Gradual pacing"
  },
  {
    key: "steady",
    label: "Steady",
    loseHint: "-500 kcal/day · ~0.45 kg/wk",
    gainHint: "+300 kcal/day · Clean growth",
    maintainHint: "0 kcal/day · Maintenance"
  },
  {
    key: "fast",
    label: "Fast",
    loseHint: "-750 kcal/day · Focused cut",
    gainHint: "+450 kcal/day · High surplus",
    maintainHint: "0 kcal/day · Performance fuel"
  }
];

const EQUIPMENT_OPTIONS = [
  { value: "Bodyweight Only", label: "Bodyweight Only", desc: "Zero gear needed" },
  { value: "Resistance Bands", label: "Resistance Bands", desc: "Light home resistance" },
  { value: "Dumbbells Only", label: "Dumbbells & Bench", desc: "Home free-weight setup" },
  { value: "Full Gym", label: "Full Commercial Gym", desc: "Barbells, cables & machines" }
];

const EXPERIENCE_OPTIONS = [
  { value: "Beginner", label: "Beginner", desc: "New or returning (< 1 yr)" },
  { value: "Intermediate", label: "Intermediate", desc: "Consistent 1–3 yrs" },
  { value: "Advanced", label: "Advanced", desc: "Structured 3+ yrs" }
];

const CARDIO_PREFERENCES: Array<{
  value: CardioPreference;
  label: string;
  hint: string;
}> = [
  { value: "run", label: "Run", hint: "Road or treadmill" },
  { value: "walk", label: "Walk", hint: "Daily steps & incline" },
  { value: "ride", label: "Ride", hint: "Outdoor or spin bike" },
  { value: "none", label: "None", hint: "Strength only for now" }
];

const DIETARY_OPTIONS = [
  "Nigerian/African",
  "Standard Mixed",
  "High Protein",
  "Low-Carb / Keto",
  "Vegetarian",
  "Vegan"
];

const COUNTRY_CURRENCY_OPTIONS: Array<{ country: string; currency: string }> = [
  { country: "Nigeria", currency: "NGN" },
  { country: "Ghana", currency: "GHS" },
  { country: "Kenya", currency: "KES" },
  { country: "South Africa", currency: "ZAR" },
  { country: "United Kingdom", currency: "GBP" },
  { country: "United States", currency: "USD" },
  { country: "Canada", currency: "CAD" },
  { country: "European Union", currency: "EUR" },
  { country: "India", currency: "INR" }
];

const CRAVING_OPTIONS = [
  "Sweet drinks",
  "Pastries & snacks",
  "Fried foods",
  "Late-night eating",
  "Soda / juice"
];

export interface OnboardingDraftState {
  step: number;
  username?: string;
  gender?: "" | "Male" | "Female" | "Non-Binary";
  ageMode?: AgeInputMode;
  ageInput?: string;
  dobInput?: string;
  unitSystem?: UnitSystem;
  heightCmInput?: string;
  heightFtInput?: string;
  heightInInput?: string;
  weightInput?: string;
  targetWeightInput?: string;
  activityLevel?: ActivityLevelKey | "";
  availableDays?: number | null;
  workoutExperience?: string;
  trainingLocation?: "Home" | "Gym" | "";
  availableEquipment?: string;
  cardioPreference?: CardioPreference | "";
  healthRestrictions?: string;
  stapleFoods?: string[];
  dietaryPreference?: string;
  mealsPerDay?: number | null;
  foodAllergies?: string;
  foodDislikes?: string;
  country?: string;
  currency?: string;
  foodBudget?: string;
  cookingTimeMin?: number | null;
  cravings?: string[];
  achievementId?: AchievementOptionId | "";
  pace?: "slow" | "steady" | "fast" | "";
  updatedAt?: string;
}

export function getOnboardingDraftKey(uid?: string | null): string {
  return `afh_onboarding_draft_${uid || "guest"}`;
}

export function loadOnboardingDraft(uid?: string | null): OnboardingDraftState | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(getOnboardingDraftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as OnboardingDraftState;
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(uid: string | null | undefined, draft: OnboardingDraftState): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      getOnboardingDraftKey(uid),
      JSON.stringify({ ...draft, updatedAt: new Date().toISOString() })
    );
  } catch {}
}

export function clearOnboardingDraft(uid?: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(getOnboardingDraftKey(uid));
  } catch {}
}

export default function OnboardingWizard() {
  const { user, completeOnboarding, replaceView } = useApp();
  const initialDraft = useMemo(() => loadOnboardingDraft(user?.uid), [user?.uid]);
  const [step, setStep] = useState<number>(() => {
    const serverStep = Number(user?.onboardingStep);
    const draftStep = Number(initialDraft?.step);
    const candidate = Number.isFinite(serverStep) && serverStep >= 1 && serverStep <= 6
      ? serverStep
      : draftStep;
    return Number.isFinite(candidate) && candidate >= 1 && candidate <= 6 ? candidate : 1;
  });
  const totalSteps = 6;
  const [lifestyleHabits, setLifestyleHabits] = useState<LifestyleHabits>(() =>
    normalizeLifestyleHabits(user?.lifestyleHabits || EMPTY_LIFESTYLE_HABITS)
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // Page 1 (About you): Optional compressed photo, @username, gender, age/DOB
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarCompressed, setAvatarCompressed] = useState<CompressedAvatarResult | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string>(() => user?.photoURL || "");
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const [avatarError, setAvatarError] = useState("");

  const [username, setUsername] = useState<string>(() =>
    initialDraft?.username
      ? sanitizeUsernameInput(initialDraft.username)
      : user?.username
        ? sanitizeUsernameInput(user.username)
        : ""
  );
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >(() => (user?.username && !validateUsername(user.username) ? "available" : "idle"));
  const [usernameMessage, setUsernameMessage] = useState<string>("");
  const [gender, setGender] = useState<"" | "Male" | "Female" | "Non-Binary">(
    () => initialDraft?.gender || ""
  );
  const [ageMode, setAgeMode] = useState<AgeInputMode>(() => initialDraft?.ageMode || "age");
  const [ageInput, setAgeInput] = useState<string>(() => initialDraft?.ageInput || "");
  const [dobInput, setDobInput] = useState<string>(() => initialDraft?.dobInput || "");

  // Page 2 (Body): Metric/imperial measurements (zero pre-filled numbers unless resumed from user draft)
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(() => initialDraft?.unitSystem || "metric");
  const [heightCmInput, setHeightCmInput] = useState<string>(() => initialDraft?.heightCmInput || "");
  const [heightFtInput, setHeightFtInput] = useState<string>(() => initialDraft?.heightFtInput || "");
  const [heightInInput, setHeightInInput] = useState<string>(() => initialDraft?.heightInInput || "");
  const [weightInput, setWeightInput] = useState<string>(() => initialDraft?.weightInput || "");
  const [targetWeightInput, setTargetWeightInput] = useState<string>(() => initialDraft?.targetWeightInput || "");

  // Page 3 (Activity and training): Activity level, workouts/week, experience, location, cardio pref
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey | "">(
    () => initialDraft?.activityLevel || ""
  );
  const [availableDays, setAvailableDays] = useState<number | null>(
    () => initialDraft?.availableDays ?? null
  );
  const [workoutExperience, setWorkoutExperience] = useState<string>(
    () => initialDraft?.workoutExperience || ""
  );
  const [trainingLocation, setTrainingLocation] = useState<"Home" | "Gym" | "">(
    () => initialDraft?.trainingLocation || ""
  );
  const [availableEquipment, setAvailableEquipment] = useState<string>(
    () => initialDraft?.availableEquipment || ""
  );
  const [cardioPreference, setCardioPreference] = useState<CardioPreference | "">(
    () => initialDraft?.cardioPreference || ""
  );
  const [healthRestrictions, setHealthRestrictions] = useState<string>(
    () => initialDraft?.healthRestrictions || ""
  );

  // Page 4 (Food): Natural foods, diet preference, meals per day, allergies, country, currency, budget, dislikes, cooking time, cravings
  const [stapleFoods, setStapleFoods] = useState<string[]>(() => initialDraft?.stapleFoods || []);
  const [dietaryPreference, setDietaryPreference] = useState<string>(
    () => initialDraft?.dietaryPreference || ""
  );
  const [mealsPerDay, setMealsPerDay] = useState<number | null>(() => initialDraft?.mealsPerDay ?? null);
  const [foodAllergies, setFoodAllergies] = useState<string>(() => initialDraft?.foodAllergies || "");
  const [foodDislikes, setFoodDislikes] = useState<string>(
    () => initialDraft?.foodDislikes || user?.foodDislikes || ""
  );
  const [country, setCountry] = useState<string>(
    () => initialDraft?.country || user?.country || "Nigeria"
  );
  const [currency, setCurrency] = useState<string>(
    () => initialDraft?.currency || user?.currency || "NGN"
  );
  const [foodBudget, setFoodBudget] = useState<string>(
    () => initialDraft?.foodBudget || user?.foodBudget || ""
  );
  const [cookingTimeMin, setCookingTimeMin] = useState<number | null>(
    () => initialDraft?.cookingTimeMin ?? user?.cookingTimeMin ?? 30
  );
  const [cravings, setCravings] = useState<string[]>(
    () => initialDraft?.cravings || user?.cravings || []
  );

  // Page 5 (Goals and result): Achievement goal, pace, live target summary, calculation toggle
  const [achievementId, setAchievementId] = useState<AchievementOptionId | "">(
    () => initialDraft?.achievementId || ""
  );
  const [pace, setPace] = useState<"slow" | "steady" | "fast" | "">(() => initialDraft?.pace || "");
  const [showEquation, setShowEquation] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>("");

  const toggleCraving = (craving: string) => {
    setCravings((prev) =>
      prev.includes(craving) ? prev.filter((item) => item !== craving) : [...prev, craving]
    );
  };

  // Persist onboarding draft per UID whenever user progresses or edits fields
  useEffect(() => {
    saveOnboardingDraft(user?.uid, {
      step,
      username,
      gender,
      ageMode,
      ageInput,
      dobInput,
      unitSystem,
      heightCmInput,
      heightFtInput,
      heightInInput,
      weightInput,
      targetWeightInput,
      activityLevel,
      availableDays,
      workoutExperience,
      trainingLocation,
      availableEquipment,
      cardioPreference,
      healthRestrictions,
      stapleFoods,
      dietaryPreference,
      mealsPerDay,
      foodAllergies,
      foodDislikes,
      country,
      currency,
      foodBudget,
      cookingTimeMin,
      cravings,
      achievementId,
      pace
    });
  }, [
    user?.uid,
    step,
    username,
    gender,
    ageMode,
    ageInput,
    dobInput,
    unitSystem,
    heightCmInput,
    heightFtInput,
    heightInInput,
    weightInput,
    targetWeightInput,
    activityLevel,
    availableDays,
    workoutExperience,
    trainingLocation,
    availableEquipment,
    cardioPreference,
    healthRestrictions,
    stapleFoods,
    dietaryPreference,
    mealsPerDay,
    foodAllergies,
    foodDislikes,
    country,
    currency,
    foodBudget,
    cookingTimeMin,
    cravings,
    achievementId,
    pace
  ]);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError("");
    setAvatarProcessing(true);
    try {
      const compressed = await compressAvatarToJpeg(file, 256, 40 * 1024);
      setAvatarCompressed(compressed);
      setAvatarPreviewUrl(compressed.dataUrl);
    } catch (err: any) {
      setAvatarError(err?.message || "Could not process selected photo.");
    } finally {
      setAvatarProcessing(false);
    }
  };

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
    () => ACHIEVEMENT_OPTIONS.find((g) => g.id === achievementId) || null,
    [achievementId]
  );

  const calculatedTargets = useMemo(() => {
    if (
      resolvedWeightKg === null ||
      resolvedHeightCm === null ||
      resolvedAge === null ||
      !gender ||
      !activityLevel ||
      !selectedGoalMeta ||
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
      goal: selectedGoalMeta.goalKey,
      fitnessGoals: selectedGoalMeta.fitnessGoalLabel,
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
    selectedGoalMeta,
    pace,
    stapleFoods,
    mealsPerDay
  ]);

  const isPageValid = (pageNum: number): boolean => {
    if (pageNum === 1) {
      const usernameOk =
        !validateUsername(username) &&
        usernameStatus !== "taken" &&
        usernameStatus !== "checking" &&
        usernameStatus !== "invalid";
      return Boolean(usernameOk && gender && resolvedAge !== null && !avatarProcessing);
    }
    if (pageNum === 2) {
      return (
        resolvedHeightCm !== null &&
        resolvedWeightKg !== null &&
        resolvedTargetWeightKg !== null
      );
    }
    if (pageNum === 3) {
      return Boolean(
        activityLevel &&
          availableDays !== null &&
          workoutExperience &&
          trainingLocation &&
          cardioPreference
      );
    }
    if (pageNum === 4) {
      return Boolean(stapleFoods.length >= 1 && dietaryPreference && mealsPerDay !== null);
    }
    if (pageNum === 5) {
      return Boolean(selectedGoalMeta && pace && calculatedTargets !== null);
    }
    if (pageNum === 6) {
      return isLifestyleHabitsComplete(lifestyleHabits);
    }
    return false;
  };

  const handleNext = () => {
    if (!isPageValid(step)) return;
    if (step < totalSteps) {
      const nextStep = step + 1;
      setStep(nextStep);
      if (user?.uid) {
        saveOnboardingStep(user.uid, nextStep).catch(() => {});
      }
    }
  };

  const handleBack = () => {
    if (step > 1) {
      const prevStep = step - 1;
      setStep(prevStep);
      if (user?.uid) {
        saveOnboardingStep(user.uid, prevStep).catch(() => {});
      }
    }
  };

  const handleFinish = async () => {
    if (
      !calculatedTargets ||
      resolvedWeightKg === null ||
      resolvedHeightCm === null ||
      resolvedAge === null ||
      !selectedGoalMeta ||
      !pace
    ) {
      return;
    }
    setSubmitError("");
    setSaving(true);
    const cleanUsername = sanitizeUsernameInput(username).trim();

    let resolvedPhotoUrl = user?.photoURL;
    if (avatarCompressed) {
      resolvedPhotoUrl = avatarCompressed.dataUrl;
      try {
        const uploadedUrl = await Promise.race([
          uploadMediaToCloud(avatarCompressed.file, `avatar_${user?.uid || "athlete"}`, "image"),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error("Avatar upload timeout")), 5500)
          )
        ]);
        if (uploadedUrl && uploadedUrl.startsWith("http")) {
          resolvedPhotoUrl = uploadedUrl;
        }
      } catch {
        // Keep compact <=40KB JPEG dataUrl fallback
      }
    } else if (!avatarPreviewUrl) {
      resolvedPhotoUrl = undefined;
    }

    const detectedTimeZone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      } catch {
        return "UTC";
      }
    })();

    try {
      const resolvedEquipment =
        availableEquipment || (trainingLocation === "Gym" ? "Full Gym" : "Bodyweight Only");
      const resolvedDays = availableDays ?? 4;
      const parsedInjuries = healthRestrictions.trim()
        ? healthRestrictions
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const track: "male" | "female" =
        String(gender).toLowerCase() === "female" ? "female" : "male";
      const matchCandidate = recommendTrainingForUser(
        {
          fitnessGoals: selectedGoalMeta.fitnessGoalLabel,
          gender,
          workoutTrack: track,
          workoutExperience,
          fitnessLevel: workoutExperience,
          trainingLocation: (trainingLocation || "Home") as "Home" | "Gym",
          availableEquipment: resolvedEquipment,
          equipment: resolvedEquipment === "Bodyweight Only" ? [] : [resolvedEquipment],
          noEquipment: resolvedEquipment === "Bodyweight Only",
          daysPerWeek: resolvedDays,
          injuries: parsedInjuries
        },
        CORE_PROGRAM_CATALOG_UI,
        { isPaidMember: Boolean(user?.isPremium || user?.subscriptionStatus === "premium") }
      );
      const matchedEntry = matchCandidate.primaryRecommendation?.program;
      const matchedProgramId = matchedEntry
        ? normalizeProgramCatalogKey(matchedEntry.progressKey || matchedEntry.id)
        : "free_foundation_workout";

      const savedProfile = await completeOnboarding({
        username: cleanUsername,
        usernameLower: normalizeUsername(cleanUsername),
        ...(resolvedPhotoUrl ? { photoURL: resolvedPhotoUrl } : {}),
        gender,
        workoutTrack: track,
        age: resolvedAge,
        dateOfBirth: ageMode === "dob" && dobInput ? dobInput : undefined,
        weight: resolvedWeightKg,
        targetWeight: resolvedTargetWeightKg ?? undefined,
        height: resolvedHeightCm,
        fitnessGoals: selectedGoalMeta.fitnessGoalLabel,
        goalPace: pace,
        activityLevel,
        workoutExperience,
        fitnessLevel: workoutExperience as "Beginner" | "Intermediate" | "Advanced",
        availableDays: resolvedDays,
        daysPerWeek: resolvedDays,
        preferredTrainingDays: resolvedDays,
        trainingLocation: (trainingLocation || "Home") as "Home" | "Gym",
        availableEquipment: resolvedEquipment,
        equipment: resolvedEquipment === "Bodyweight Only" ? [] : [resolvedEquipment],
        noEquipment: resolvedEquipment === "Bodyweight Only",
        cardioPreference: (cardioPreference || "none") as CardioPreference,
        injuries: parsedInjuries.length > 0 ? parsedInjuries : ["none"],
        healthRestrictions: healthRestrictions.trim() || "None",
        activeProgramId: user?.activeProgramId || matchedProgramId,
        activeProgramUpdatedAt: new Date().toISOString(),
        dietaryPreference,
        foodAllergies: foodAllergies.trim() || "None",
        foodDislikes: foodDislikes.trim() || undefined,
        country: country.trim() || "Nigeria",
        countryRegion: country.trim() || "Nigeria",
        currency: currency.trim() || "NGN",
        foodBudget: foodBudget.trim() || undefined,
        cookingTimeMin: cookingTimeMin ?? 30,
        cravings: Array.from(
          new Set([
            ...cravings,
            ...(lifestyleHabits.cravedFoods || []).filter((c) => c !== "Other"),
            ...(lifestyleHabits.cravedFoodsOther?.trim()
              ? [lifestyleHabits.cravedFoodsOther.trim()]
              : []),
          ])
        ).slice(0, 12),
        lifestyleHabits: normalizeLifestyleHabits({
          ...lifestyleHabits,
          updatedAt: new Date().toISOString(),
        }),
        timeZone: detectedTimeZone,
        onboardingCompleted: true,
        onboardingStep: 5,
        nutritionProfile: calculatedTargets
      } as any);
      try {
        localStorage.setItem("fit_athlete_fitness_level", workoutExperience.toLowerCase());
        localStorage.setItem("fit_user_fitness_level", workoutExperience.toLowerCase());
      } catch {
        // Ignore restricted storage mode
      }
      clearOnboardingDraft(savedProfile?.uid || user?.uid);
      replaceView(getPostOnboardingDestination(savedProfile || user));
    } catch (err: unknown) {
      const errObj = err as { code?: string; message?: string } | null;
      const baseMsg =
        err instanceof Error && err.message
          ? err.message
          : "Could not save your profile right now. Please try again.";
      const msg = errObj?.code ? `${baseMsg} (${errObj.code})` : baseMsg;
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
            PAGE {step} OF {totalSteps}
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
          {/* PAGE 1: ABOUT YOU (OPTIONAL PHOTO, USERNAME, GENDER, AGE/DOB) */}
          {step === 1 && (
            <div id="onboarding_step_1" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2">
                  <User className="w-5 h-5 text-[#E53935]" /> About You
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Add an optional profile photo, choose your @username, and enter your age.
                </p>
              </div>

              {/* Optional Profile Photo */}
              <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileSelected}
                  className="hidden"
                />
                {avatarPreviewUrl ? (
                  <img
                    src={avatarPreviewUrl}
                    alt="Profile preview"
                    className="w-14 h-14 rounded-2xl object-cover border-2 border-[#E53935] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[#E53935]/12 border border-[#E53935]/30 text-[#E53935] flex items-center justify-center shrink-0">
                    <Camera className="w-6 h-6" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-black uppercase tracking-wide">
                    Profile Photo <span className="text-[#737373] font-normal">(Optional)</span>
                  </div>
                  <p className="text-[11px] text-[#666666] dark:text-neutral-400">
                    {avatarCompressed
                      ? `Optimized to ${avatarCompressed.width}×${avatarCompressed.height}px (${Math.round(avatarCompressed.byteLength / 1024)} KB JPEG)`
                      : "Downscaled on device (≤ 256px, ≤ 40 KB JPEG)."}
                  </p>
                  {avatarError && <p className="text-[11px] text-rose-500 font-semibold">{avatarError}</p>}
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarProcessing}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      {avatarProcessing
                        ? "Optimizing..."
                        : avatarPreviewUrl
                          ? "Change Photo"
                          : "Choose Photo"}
                    </button>
                    {avatarPreviewUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarCompressed(null);
                          setAvatarPreviewUrl("");
                        }}
                        aria-label="Remove photo"
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[11px] font-bold text-[#666666] dark:text-neutral-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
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
                  Gender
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

          {/* PAGE 2: BODY (HEIGHT, CURRENT WEIGHT, TARGET WEIGHT, METRIC/IMPERIAL) */}
          {step === 2 && (
            <div id="onboarding_step_2" className="space-y-5 text-left">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2">
                    <Scale className="w-5 h-5 text-[#E53935]" /> Body
                  </h2>
                  <p className="text-xs text-[#555555] dark:text-neutral-400">
                    Enter your actual height and weights. Nothing is pre-filled.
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
                    Target Weight ({unitSystem === "metric" ? "30–250 kg" : "66–551 lbs"})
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

          {/* PAGE 3: ACTIVITY AND TRAINING */}
          {step === 3 && (
            <div id="onboarding_step_3" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2">
                  <Activity className="w-5 h-5 text-[#E53935]" /> Activity and Training
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Sets your daily activity multiplier, weekly rhythm, training location, and cardio focus.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                  Activity Level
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                    Training Location
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["Gym", "Home"] as const).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => {
                          setTrainingLocation(loc);
                          if (!availableEquipment) {
                            setAvailableEquipment(loc === "Gym" ? "Full Gym" : "Bodyweight Only");
                          }
                        }}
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
                        {eq.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Cardio Preference
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CARDIO_PREFERENCES.map((cp) => (
                    <button
                      key={cp.value}
                      type="button"
                      onClick={() => setCardioPreference(cp.value)}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        cardioPreference === cp.value
                          ? "bg-[#E53935] text-white border-[#E53935]"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                      }`}
                    >
                      <div className="text-xs font-black">{cp.label}</div>
                      <div
                        className={`text-[10px] ${
                          cardioPreference === cp.value
                            ? "text-white/85"
                            : "text-[#666666] dark:text-neutral-400"
                        }`}
                      >
                        {cp.hint}
                      </div>
                    </button>
                  ))}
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
                  className="w-full min-h-[40px] px-3.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* PAGE 4: FOOD (NATURAL FOODS, DIET PREFERENCE, MEALS PER DAY, ALLERGIES) */}
          {step === 4 && (
            <div id="onboarding_step_4" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2">
                  <Heart className="w-5 h-5 text-[#E53935]" /> Food
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Choose the natural foods you eat, your diet style, daily meal count, and any allergies.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                    Natural Foods You Eat (Pick at least 1)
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
                    Diet Preference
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
              </div>

              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                  Allergies (Optional)
                </label>
                <input
                  type="text"
                  value={foodAllergies}
                  onChange={(e) => setFoodAllergies(e.target.value)}
                  placeholder="Optional — e.g. peanuts, shellfish, dairy"
                  className="w-full min-h-[42px] px-3.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                />
              </div>

              {/* Country, Currency, Budget & Dislikes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                    Country
                  </label>
                  <select
                    value={country}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setCountry(nextCountry);
                      const matched = COUNTRY_CURRENCY_OPTIONS.find((c) => c.country === nextCountry);
                      if (matched) setCurrency(matched.currency);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl text-xs font-bold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  >
                    {COUNTRY_CURRENCY_OPTIONS.map((c) => (
                      <option key={c.country} value={c.country}>
                        {c.country} ({c.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                    Food Budget (Optional)
                  </label>
                  <input
                    type="text"
                    value={foodBudget}
                    onChange={(e) => setFoodBudget(e.target.value)}
                    placeholder={`e.g. 5000 ${currency}/day`}
                    className="w-full min-h-[40px] px-3 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                    Cooking Time
                  </label>
                  <select
                    value={String(cookingTimeMin ?? 30)}
                    onChange={(e) => setCookingTimeMin(Number(e.target.value) || 30)}
                    className="w-full min-h-[40px] px-3 rounded-xl text-xs font-bold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  >
                    <option value="15">Quick (15 mins)</option>
                    <option value="30">Moderate (30 mins)</option>
                    <option value="45">Full Prep (45 mins)</option>
                    <option value="60">Batch Cook (60 mins)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                    Foods You Dislike (Optional)
                  </label>
                  <input
                    type="text"
                    value={foodDislikes}
                    onChange={(e) => setFoodDislikes(e.target.value)}
                    placeholder="e.g. liver, mushrooms, okra"
                    className="w-full min-h-[40px] px-3 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 focus:border-[#E53935] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                    Cravings to Tackle (Optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CRAVING_OPTIONS.map((item) => {
                      const picked = cravings.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleCraving(item)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            picked
                              ? "bg-[#E53935] text-white border-[#E53935]"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#444] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 5: GOALS AND RESULT */}
          {step === 5 && (
            <div id="onboarding_step_5" className="space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2">
                  <Target className="w-5 h-5 text-[#E53935]" /> Goals &amp; Daily Targets
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Pick your main outcome and pace to unlock your personalized calorie, macro, and hydration targets.
                </p>
              </div>

              {/* 6 Achievement Options */}
              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                  What You Want To Achieve
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ACHIEVEMENT_OPTIONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAchievementId(item.id)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        achievementId === item.id
                          ? "border-[#E53935] bg-[#E53935]/12 text-[#171717] dark:text-white ring-1 ring-[#E53935]"
                          : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                      }`}
                    >
                      <div className="text-xs font-black">{item.title}</div>
                      <div className="text-[10px] text-[#555555] dark:text-neutral-400 mt-0.5 leading-snug line-clamp-2">
                        {item.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Pace: slow, steady, fast */}
              <div>
                <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">
                  Pace
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PACE_OPTIONS.map((p) => {
                    const goalKey = selectedGoalMeta?.goalKey || "maintain";
                    const hint =
                      goalKey === "gain"
                        ? p.gainHint
                        : goalKey === "lose"
                          ? p.loseHint
                          : p.maintainHint;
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

              {/* Calculated Targets Summary Card */}
              {calculatedTargets ? (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div className="col-span-2 sm:col-span-1 p-3 rounded-2xl bg-gradient-to-br from-[#E53935]/15 to-[#D4AF37]/10 border border-[#E53935]/30">
                      <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-[#E53935] font-bold">
                        <Flame className="w-3.5 h-3.5" /> Calories
                      </div>
                      <div className="text-xl font-black mt-0.5 tabular-nums">
                        {calculatedTargets.calorieTarget.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-[#666666] dark:text-neutral-400">kcal / day</div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                        Protein
                      </div>
                      <div className="text-lg font-black mt-0.5 tabular-nums">
                        {calculatedTargets.proteinTargetG}g
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                        Carbs
                      </div>
                      <div className="text-lg font-black mt-0.5 tabular-nums">
                        {calculatedTargets.carbsTargetG}g
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <div className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                        Fat
                      </div>
                      <div className="text-lg font-black mt-0.5 tabular-nums">
                        {calculatedTargets.fatTargetG}g
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-sky-500">
                        <Droplets className="w-3.5 h-3.5" /> Water
                      </div>
                      <div className="text-lg font-black mt-0.5 tabular-nums">
                        {(calculatedTargets.waterTargetMl / 1000).toFixed(1)}L
                      </div>
                    </div>
                  </div>

                  {/* How we calculated this toggle */}
                  <div className="rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowEquation((v) => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 text-[#D4AF37]" />
                        How we calculated this
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${showEquation ? "rotate-180" : ""}`}
                      />
                    </button>
                    {showEquation && (
                      <div className="px-3.5 pb-3 pt-1 text-[11px] leading-relaxed text-[#555555] dark:text-neutral-300 border-t border-[#E5E5E5] dark:border-neutral-800 font-mono">
                        {calculatedTargets.equationSummary}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs text-[#666666] dark:text-neutral-400">
                  Select your goal and pace above to preview your daily calorie, macro, and water targets.
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-500 font-semibold flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="break-words">{submitError}</span>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleFinish}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="text-left">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#171717] dark:text-white">
                  Lifestyle &amp; Daily Habits
                </h2>
                <p className="text-xs sm:text-sm text-[#666666] dark:text-neutral-400 mt-1">
                  Your AI Coach and Nutrition Hub use these answers to give practical, supportive, non-judgmental guidance tailored to your routine.
                </p>
              </div>
              <StepLifestyleHabits value={lifestyleHabits} onChange={setLifestyleHabits} />
            </div>
          )}
        </div>

        {/* Navigation Footer */}
        <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
          ) : (
            <div />
          )}

          {step < totalSteps ? (
            <button
              type="button"
              disabled={!pageValid}
              onClick={handleNext}
              className="min-h-[44px] px-6 py-2 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving || !calculatedTargets || !pageValid}
              onClick={handleFinish}
              className="min-h-[46px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#E53935] to-[#D4AF37] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg"
            >
              <Sparkles className="w-4 h-4" />
              <span>{saving ? "Saving Targets..." : "Finish"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
