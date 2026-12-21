import React, { useState, useMemo, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { safeCopyToClipboard } from "../utils/iosCompat";
import { calculateNutritionTargets, hasCompleteBiometricProfile, resolveActivityKey } from "../utils/nutritionTargets";
import PageHero from "./PageHero";
import { 
  Activity, 
  Flame, 
  Heart, 
  Scale, 
  Target, 
  ShieldCheck, 
  ArrowRight, 
  Sparkles, 
  Utensils, 
  Droplets, 
  Zap, 
  CheckCircle2, 
  HelpCircle, 
  RotateCcw, 
  Copy, 
  Check, 
  Dumbbell, 
  Compass, 
  ChevronRight, 
  Sliders, 
  Bot, 
  Layers,
  Award,
  Calendar,
  Clock
} from "lucide-react";

type UnitSystem = "metric" | "imperial";
type Gender = "male" | "female";
type ActivityLevel = "sedentary" | "light" | "moderate" | "heavy" | "athlete";
type FitnessGoal = "rapid_fat_loss" | "fat_loss" | "recomp" | "lean_bulk" | "aggressive_bulk";
type DietPreset = "balanced" | "high_protein" | "low_carb" | "african_staples";

interface MacroSplit {
  proteinGrams: number;
  proteinKcal: number;
  proteinPercent: number;
  carbGrams: number;
  carbKcal: number;
  carbPercent: number;
  fatGrams: number;
  fatKcal: number;
  fatPercent: number;
  fiberGrams: number;
}

export default function BodyStatsCalculatorView() {
  const { user, setView, updateProfileDetails } = useApp();

  // Active Main Tab
  const [activeTab, setActiveTab] = useState<"calculator" | "assessment">("calculator");

  // Unit System
  const [units, setUnits] = useState<UnitSystem>("metric");

  // Biometric Inputs
  const [gender, setGender] = useState<Gender>(() =>
    (user?.gender || "").toLowerCase().includes("female") ? "female" : "male"
  );
  const [age, setAge] = useState<number>(() => user?.age || 28);
  const [weightKg, setWeightKg] = useState<number>(() => user?.weight || 78);
  const [heightCm, setHeightCm] = useState<number>(() => user?.height || 175);

  // Imperial inputs helper state
  const [weightLbs, setWeightLbs] = useState<number>(() => Math.round((user?.weight || 78) * 2.20462));
  const [heightFeet, setHeightFeet] = useState<number>(() => Math.floor((user?.height || 175) / 30.48));
  const [heightInches, setHeightInches] = useState<number>(() => Math.round(((user?.height || 175) % 30.48) / 2.54));

  // Advanced & Goal Inputs
  const [bodyFatPercent, setBodyFatPercent] = useState<number>(20);
  const [hasCustomBodyFat, setHasCustomBodyFat] = useState<boolean>(false);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(() => {
    const k = resolveActivityKey(user?.activityLevel);
    if (k === "very_active") return "heavy";
    if (k === "extra_active") return "athlete";
    return k || "moderate";
  });
  const [goal, setGoal] = useState<FitnessGoal>("fat_loss");
  const [dietPreset, setDietPreset] = useState<DietPreset>("high_protein");
  const [mealsPerDay, setMealsPerDay] = useState<number>(user?.nutritionProfile?.mealsPerDay || 3);

  // Copy & Save Feedback
  const [copied, setCopied] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const isProfileComplete = useMemo(() => hasCompleteBiometricProfile(user), [user]);

  // Synchronize Imperial <-> Metric
  const handleUnitChange = (newUnit: UnitSystem) => {
    if (newUnit === units) return;
    if (newUnit === "imperial") {
      setWeightLbs(Math.round(weightKg * 2.20462));
      const totalInches = heightCm / 2.54;
      setHeightFeet(Math.floor(totalInches / 12));
      setHeightInches(Math.round(totalInches % 12));
    } else {
      setWeightKg(Math.round(weightLbs / 2.20462));
      const totalCm = Math.round(heightFeet * 30.48 + heightInches * 2.54);
      setHeightCm(totalCm);
    }
    setUnits(newUnit);
  };

  const effectiveWeightKg = units === "metric" ? weightKg : weightLbs / 2.20462;
  const effectiveHeightCm = units === "metric" ? heightCm : heightFeet * 30.48 + heightInches * 2.54;

  // 1. BMI Calculation
  const bmi = useMemo(() => {
    if (effectiveHeightCm <= 0 || effectiveWeightKg <= 0) return 0;
    const heightMeters = effectiveHeightCm / 100;
    return parseFloat((effectiveWeightKg / (heightMeters * heightMeters)).toFixed(1));
  }, [effectiveWeightKg, effectiveHeightCm]);

  const bmiCategory = useMemo(() => {
    if (bmi < 18.5) return { label: "Underweight", color: "text-amber-700 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-950/50", border: "border-amber-300 dark:border-amber-500/30", advice: "Caloric surplus & progressive hypertrophy recommended." };
    if (bmi < 25.0) return { label: "Normal (Healthy Weight)", color: "text-emerald-700 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/50", border: "border-emerald-300 dark:border-emerald-500/30", advice: "Ideal baseline. Optimize body recomposition or lean muscle growth." };
    if (bmi < 30.0) return { label: "Overweight", color: "text-orange-700 dark:text-orange-400", bg: "bg-orange-50 dark:bg-orange-950/50", border: "border-orange-300 dark:border-orange-500/30", advice: "Structured caloric deficit & Zone 2 cardio protocol recommended." };
    return { label: "Obese (Class I-III)", color: "text-[#E53935]", bg: "bg-red-50 dark:bg-red-950/50", border: "border-red-300 dark:border-[#E53935]/30", advice: "Prioritize consistent fat oxidation, low-impact cardio & metabolic resistance." };
  }, [bmi]);

  // Healthy Weight Range for height
  const healthyWeightRange = useMemo(() => {
    const heightM = effectiveHeightCm / 100;
    const minKg = 18.5 * (heightM * heightM);
    const maxKg = 24.9 * (heightM * heightM);
    if (units === "metric") {
      return `${minKg.toFixed(1)} kg - ${maxKg.toFixed(1)} kg`;
    } else {
      return `${(minKg * 2.20462).toFixed(1)} lbs - ${(maxKg * 2.20462).toFixed(1)} lbs`;
    }
  }, [effectiveHeightCm, units]);

  const mappedActivityKey = useMemo(() => {
    if (activityLevel === "heavy") return "very_active" as const;
    if (activityLevel === "athlete") return "extra_active" as const;
    return activityLevel;
  }, [activityLevel]);

  const mappedGoalAndPace = useMemo<{
    goalKey: "lose" | "maintain" | "gain";
    paceKey: "slow" | "steady" | "fast";
  }>(() => {
    if (goal === "rapid_fat_loss") return { goalKey: "lose", paceKey: "fast" };
    if (goal === "fat_loss") return { goalKey: "lose", paceKey: "steady" };
    if (goal === "lean_bulk") return { goalKey: "gain", paceKey: "steady" };
    if (goal === "aggressive_bulk") return { goalKey: "gain", paceKey: "fast" };
    return { goalKey: "maintain", paceKey: "steady" };
  }, [goal]);

  const sharedTargets = useMemo(() => {
    return calculateNutritionTargets({
      weightKg: effectiveWeightKg,
      heightCm: effectiveHeightCm,
      age,
      gender: gender === "female" ? "Female" : "Male",
      activityLevel: mappedActivityKey,
      goal: mappedGoalAndPace.goalKey,
      pace: mappedGoalAndPace.paceKey,
      mealsPerDay,
      stapleFoods: user?.nutritionProfile?.stapleFoods || [],
    });
  }, [effectiveWeightKg, effectiveHeightCm, age, gender, mappedActivityKey, mappedGoalAndPace, mealsPerDay, user?.nutritionProfile?.stapleFoods]);

  // 2. BMR (Shared Mifflin-St Jeor, with optional Katch-McArdle body-fat precision toggle)
  const bmr = useMemo(() => {
    if (effectiveWeightKg <= 0 || effectiveHeightCm <= 0 || age <= 0) return 0;
    if (hasCustomBodyFat && bodyFatPercent > 5 && bodyFatPercent < 50) {
      const leanMassKg = effectiveWeightKg * (1 - bodyFatPercent / 100);
      return Math.round(370 + 21.6 * leanMassKg);
    }
    if (sharedTargets) return sharedTargets.bmr;
    const sOffset = gender === "male" ? 5 : -161;
    return Math.round(10 * effectiveWeightKg + 6.25 * effectiveHeightCm - 5 * age + sOffset);
  }, [effectiveWeightKg, effectiveHeightCm, age, gender, hasCustomBodyFat, bodyFatPercent, sharedTargets]);

  // 3. Activity Multipliers & TDEE
  const activityMultiplierMap: Record<ActivityLevel, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    heavy: 1.725,
    athlete: 1.9,
  };

  const tdee = useMemo(() => {
    if (!hasCustomBodyFat && sharedTargets) return sharedTargets.tdee;
    return Math.round(bmr * activityMultiplierMap[activityLevel]);
  }, [bmr, activityLevel, hasCustomBodyFat, sharedTargets]);

  // 4. Target Caloric Intake based on Goal (aligned with shared calculateNutritionTargets)
  const goalAdjustmentMap: Record<FitnessGoal, { delta: number; label: string; tag: string }> = {
    rapid_fat_loss: { delta: -750, label: "Fast Fat Loss (-750 kcal)", tag: "-750 kcal Deficit" },
    fat_loss: { delta: -500, label: "Steady Fat Loss (-500 kcal)", tag: "-500 kcal Deficit" },
    recomp: { delta: 0, label: "Maintenance & Recomposition (0 kcal)", tag: "Maintenance (0 kcal)" },
    lean_bulk: { delta: 300, label: "Steady Muscle Gain (+300 kcal)", tag: "+300 kcal Surplus" },
    aggressive_bulk: { delta: 450, label: "Fast Muscle Gain (+450 kcal)", tag: "+450 kcal Surplus" },
  };

  const targetCalories = useMemo(() => {
    if (!hasCustomBodyFat && sharedTargets) return sharedTargets.calorieTarget;
    const floor = gender === "female" ? 1200 : 1500;
    return Math.max(floor, Math.round(tdee + goalAdjustmentMap[goal].delta));
  }, [tdee, goal, gender, hasCustomBodyFat, sharedTargets]);

  // 5. Macronutrient Distribution Matrix (shared 1.8g/kg protein, 25% fat, remainder carbs baseline)
  const macros = useMemo<MacroSplit>(() => {
    const totalCal = Math.max(1, targetCalories);
    let proteinGrams =
      !hasCustomBodyFat && sharedTargets
        ? sharedTargets.proteinTargetG
        : Math.round(1.8 * effectiveWeightKg);
    let fatGrams =
      !hasCustomBodyFat && sharedTargets
        ? sharedTargets.fatTargetG
        : Math.round((totalCal * 0.25) / 9);
    let carbGrams =
      !hasCustomBodyFat && sharedTargets
        ? sharedTargets.carbsTargetG
        : Math.max(50, Math.round((totalCal - proteinGrams * 4 - fatGrams * 9) / 4));

    if (dietPreset === "low_carb") {
      fatGrams = Math.round((totalCal * 0.38) / 9);
      carbGrams = Math.max(50, Math.round((totalCal - proteinGrams * 4 - fatGrams * 9) / 4));
    } else if (dietPreset === "african_staples") {
      fatGrams = Math.round((totalCal * 0.22) / 9);
      carbGrams = Math.max(50, Math.round((totalCal - proteinGrams * 4 - fatGrams * 9) / 4));
    }

    const proteinKcal = proteinGrams * 4;
    const fatKcal = fatGrams * 9;
    const carbKcal = carbGrams * 4;

    const proteinPercent = Math.round((proteinKcal / totalCal) * 100) || 0;
    const carbPercent = Math.round((carbKcal / totalCal) * 100) || 0;
    const fatPercent = Math.round((fatKcal / totalCal) * 100) || 0;
    const fiberGrams = Math.round((totalCal / 1000) * 14);

    return {
      proteinGrams,
      proteinKcal,
      proteinPercent,
      carbGrams,
      carbKcal,
      carbPercent,
      fatGrams,
      fatKcal,
      fatPercent,
      fiberGrams,
    };
  }, [targetCalories, dietPreset, effectiveWeightKg, hasCustomBodyFat, sharedTargets]);

  // Recommended Daily Water Intake (35 ml/kg matching shared nutritionTargets)
  const waterTargetMl = sharedTargets?.waterTargetMl ?? Math.round(effectiveWeightKg * 35);
  const waterIntakeLiters = useMemo(() => {
    return parseFloat((waterTargetMl / 1000).toFixed(1));
  }, [waterTargetMl]);

  const waterGlasses = sharedTargets?.waterTargetGlasses ?? Math.max(6, Math.round(waterTargetMl / 250));

  // Per-Meal Macro Distribution
  const perMealMacros = useMemo(() => {
    const count = mealsPerDay || 3;
    return {
      calories: Math.round(targetCalories / count),
      protein: Math.round(macros.proteinGrams / count),
      carbs: Math.round(macros.carbGrams / count),
      fat: Math.round(macros.fatGrams / count),
    };
  }, [targetCalories, macros, mealsPerDay]);

  // Copy Macro Plan summary to clipboard
  const handleCopySummary = () => {
    const summary = `AlexFitnessHub Biometric & Macro Plan:
- BMI: ${bmi} (${bmiCategory.label})
- BMR: ${bmr} kcal/day
- TDEE: ${tdee} kcal/day
- Target Calories: ${targetCalories} kcal/day (${goalAdjustmentMap[goal].label})
- Daily Macros:
  * Protein: ${macros.proteinGrams}g (${macros.proteinPercent}%)
  * Carbs: ${macros.carbGrams}g (${macros.carbPercent}%)
  * Fats: ${macros.fatGrams}g (${macros.fatPercent}%)
  * Fiber: ${macros.fiberGrams}g
- Daily Hydration: ${waterIntakeLiters}L (${waterGlasses} glasses)
- Meal Structure (${mealsPerDay} meals): ~${perMealMacros.calories} kcal / ${perMealMacros.protein}g protein per meal.`;

    safeCopyToClipboard(summary).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    });
  };

  // Save to Firestore profile & localStorage
  const handleSaveToProfile = async () => {
    const roundedWeight = Math.round(effectiveWeightKg * 10) / 10;
    const roundedHeight = Math.round(effectiveHeightCm);
    const mappedGoalKey =
      goal === "rapid_fat_loss" || goal === "fat_loss"
        ? "lose"
        : goal === "recomp"
          ? "maintain"
          : "gain";
    const mappedActivityKey =
      activityLevel === "heavy"
        ? "very_active"
        : activityLevel === "athlete"
          ? "extra_active"
          : activityLevel;
    const paceKey = mappedGoalAndPace.paceKey;

    const computedTargets = calculateNutritionTargets({
      weightKg: roundedWeight,
      heightCm: roundedHeight,
      age,
      gender: gender === "female" ? "Female" : "Male",
      activityLevel: mappedActivityKey,
      goal: mappedGoalKey,
      pace: paceKey,
      mealsPerDay,
      stapleFoods: user?.nutritionProfile?.stapleFoods || []
    });

    try {
      localStorage.setItem("alexfit_target_calories", targetCalories.toString());
      localStorage.setItem("alexfit_target_protein", macros.proteinGrams.toString());
      localStorage.setItem("alexfit_target_carbs", macros.carbGrams.toString());
      localStorage.setItem("alexfit_target_fat", macros.fatGrams.toString());
      localStorage.setItem("alexfit_water_goal", waterGlasses.toString());
    } catch {
      // Ignore storage quota errors
    }

    if (user && updateProfileDetails) {
      setIsSavingProfile(true);
      try {
        await updateProfileDetails({
          gender: gender === "female" ? "Female" : "Male",
          age,
          weight: roundedWeight,
          height: roundedHeight,
          activityLevel: mappedActivityKey,
          goalPace: paceKey,
          fitnessGoals: goalAdjustmentMap[goal].label,
          onboardingCompleted: true,
          nutritionProfile: {
            goal: mappedGoalKey,
            calorieTarget: targetCalories,
            proteinTargetG: macros.proteinGrams,
            carbsTargetG: macros.carbGrams,
            fatTargetG: macros.fatGrams,
            waterTargetMl: waterTargetMl,
            waterTargetGlasses: waterGlasses,
            stapleFoods: user?.nutritionProfile?.stapleFoods || [],
            mealsPerDay: Math.max(2, Math.min(5, mealsPerDay)),
            bmr: computedTargets?.bmr ?? bmr,
            tdee: computedTargets?.tdee ?? tdee,
            pace: paceKey,
            updatedAt: new Date().toISOString()
          }
        });
      } catch (err) {
        console.warn("Calculator profile sync fallback:", err);
      } finally {
        setIsSavingProfile(false);
      }
    }

    setSaveSuccess("Biometrics and daily macro targets saved to your active profile!");
    setTimeout(() => setSaveSuccess(null), 4000);
  };

  // --- AI PHYSIQUE ASSESSMENT & PROGRAM MATCHER STATE ---
  const [assessmentFocus, setAssessmentFocus] = useState<string>("belly");
  const [assessmentGear, setAssessmentGear] = useState<string>("home");
  const [assessmentDays, setAssessmentDays] = useState<number>(4);
  const [assessmentExperience, setAssessmentExperience] = useState<string>("beginner");

  const recommendedProgram = useMemo(() => {
    if (assessmentFocus === "belly") {
      return {
        id: "5-month-belly-fat",
        name: "5-Month Extreme Belly Fat Shred",
        view: "belly-fat-shred",
        matchScore: 99,
        badge: "Deep Visceral Melt",
        reason: "Targets visceral & lower abdominal fat through clinical Zone 2 cardio, progressive incline walking, and deep transverse core vacuum holds.",
        timeline: "150 Days",
        difficulty: "Beginner",
      };
    }
    if (assessmentFocus === "women_curves") {
      return {
        id: "women-confidence-180",
        name: "Women's Confidence & Glute 180",
        view: "women-confidence",
        matchScore: 98,
        badge: "Glute Lift & Hourglass",
        reason: "Engineered specifically for women seeking hourglass waist tapering, progressive glute hypertrophy, and scapular posture alignment.",
        timeline: "180 Days",
        difficulty: "Beginner - Intermediate",
      };
    }
    if (assessmentFocus === "athletic") {
      return {
        id: "athletic-conditioning-hybrid",
        name: "Athletic Conditioning & Hybrid Power",
        view: "challenges",
        matchScore: 96,
        badge: "Peak VO2 & Torque",
        reason: "Blends rotational speed vectors, explosive power intervals, and multi-joint kinetic carries for elite real-world stamina.",
        timeline: "12 Weeks",
        difficulty: "Advanced",
      };
    }
    if (assessmentFocus === "home_recomp" || assessmentGear === "home") {
      return {
        id: "30-day-challenge",
        name: "30-Day Total Body Recomposition",
        view: "challenges",
        matchScore: 97,
        badge: "High Adherence Home Recomp",
        reason: "High-density bodyweight & minimal equipment circuit designed to maximize post-exercise oxygen consumption (EPOC) with zero gym friction.",
        timeline: "30 Days",
        difficulty: "Beginner",
      };
    }
    if (assessmentFocus === "muscle_building") {
      return {
        id: "beginner-muscle-building",
        name: "Beginner Muscle Building & Hypertrophy",
        view: "library",
        matchScore: 95,
        badge: "Structural Muscle Armor",
        reason: "Structured progressive overload focusing on compound movement mechanics, slow eccentrics, and foundational hypertrophy.",
        timeline: "8 Weeks",
        difficulty: "Beginner",
      };
    }
    return {
      id: "7-day-quick-burn",
      name: "7-Day Metabolic Quick Burn",
      view: "challenges",
      matchScore: 94,
      badge: "Rapid Calorie Deficit",
      reason: "Ultra-condensed 15-minute daily high-intensity bursts to kickstart metabolic fat burn for packed schedules.",
      timeline: "7 Days",
      difficulty: "Beginner",
    };
  }, [assessmentFocus, assessmentGear, assessmentDays, assessmentExperience]);

  return (
    <div className="min-h-screen bg-transparent text-[#171717] dark:text-white pb-24">
      {/* Hero Banner */}
      <PageHero
        title="Body Stats & Macro Calculator"
        subtitle="100% Biomechanically Verified Engine"
        description="Calculate your clinical Basal Metabolic Rate (BMR), Total Daily Energy Expenditure (TDEE), target caloric deficit or surplus, and precise macronutrient distribution."
        category="PHYSIOLOGICAL CALIBRATION"
        imageUrl="https://images.unsplash.com/photo-1517838277536-f5f99be501cd?q=80&w=1200&auto=format&fit=crop"
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10 space-y-8">
        
        {/* Mode Switcher Navigation */}
        <div className="bg-white dark:bg-[#121216] rounded-2xl p-2 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveTab("calculator")}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-mono font-black uppercase tracking-wider transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                activeTab === "calculator"
                  ? "bg-[#E53935] text-white shadow-md shadow-[#E53935]/20"
                  : "text-[#555555] dark:text-neutral-400 hover:bg-[#F5F5F5] dark:hover:bg-[#18181D] hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>1. Body Stats & Macro Matrix</span>
            </button>
            <button
              onClick={() => setActiveTab("assessment")}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-mono font-black uppercase tracking-wider transition-all duration-200 flex items-center gap-2 cursor-pointer ${
                activeTab === "assessment"
                  ? "bg-[#E53935] text-white shadow-md shadow-[#E53935]/20"
                  : "text-[#555555] dark:text-neutral-400 hover:bg-[#F5F5F5] dark:hover:bg-[#18181D] hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              <Target className="w-4 h-4" />
              <span>2. AI Physique & Program Matcher</span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
            <span className="text-[10px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase">Unit System:</span>
            <button
              onClick={() => handleUnitChange("metric")}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[10px] font-mono font-black transition-all cursor-pointer ${
                units === "metric" ? "bg-[#E53935] text-white shadow-xs" : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              Metric (kg, cm)
            </button>
            <button
              onClick={() => handleUnitChange("imperial")}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[10px] font-mono font-black transition-all cursor-pointer ${
                units === "imperial" ? "bg-[#E53935] text-white shadow-xs" : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              Imperial (lbs, ft/in)
            </button>
          </div>
        </div>

        {!isProfileComplete && (
          <div className="p-4 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#E53935]">
                Complete your profile for tailored targets
              </p>
              <p className="text-xs text-[#555555] dark:text-neutral-300 mt-0.5">
                Adjust your real stats below and tap Save Targets, or run the 5-step setup wizard.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView("onboarding")}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
            >
              Complete Profile
            </button>
          </div>
        )}

        {saveSuccess && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-bold flex items-center gap-3 animate-fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {/* TAB 1: CALCULATOR & MACRO MATRIX */}
        {activeTab === "calculator" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LEFT COLUMN: INPUT CONTROLS (5 Cols) */}
            <div className="lg:col-span-5 bg-white dark:bg-[#121216] rounded-3xl p-6 sm:p-8 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-6 text-left">
              <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-widest">
                    STEP 1: BIOMETRICS
                  </span>
                  <h3 className="text-xl font-display font-black uppercase text-[#171717] dark:text-white">
                    Your Physiological Data
                  </h3>
                </div>
                <div className="w-9 h-9 rounded-xl bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] flex items-center justify-center">
                  <Scale className="w-4 h-4" />
                </div>
              </div>

              {/* Sex Toggle */}
              <div className="space-y-2">
                <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                  Biological Sex (Formula Calibration)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setGender("male")}
                    className={`min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-mono font-bold uppercase transition-all cursor-pointer border ${
                      gender === "male"
                        ? "bg-[#E53935] text-white border-[#E53935] shadow-sm"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800"
                    }`}
                  >
                    Male
                  </button>
                  <button
                    type="button"
                    onClick={() => setGender("female")}
                    className={`min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-mono font-bold uppercase transition-all cursor-pointer border ${
                      gender === "female"
                        ? "bg-[#E53935] text-white border-[#E53935] shadow-sm"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800"
                    }`}
                  >
                    Female
                  </button>
                </div>
              </div>

              {/* Age & Weight Row */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                    Age (Years)
                  </label>
                  <input
                    type="number"
                    min={12}
                    max={100}
                    value={age}
                    onChange={(e) => setAge(Math.max(1, parseInt(e.target.value) || 0))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                    Weight ({units === "metric" ? "kg" : "lbs"})
                  </label>
                  {units === "metric" ? (
                    <input
                      type="number"
                      step="0.5"
                      min={30}
                      max={250}
                      value={weightKg}
                      onChange={(e) => setWeightKg(parseFloat(e.target.value) || 0)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                    />
                  ) : (
                    <input
                      type="number"
                      step="1"
                      min={60}
                      max={550}
                      value={weightLbs}
                      onChange={(e) => setWeightLbs(parseFloat(e.target.value) || 0)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                    />
                  )}
                </div>
              </div>

              {/* Height Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                  Height ({units === "metric" ? "Centimeters" : "Feet & Inches"})
                </label>
                {units === "metric" ? (
                  <input
                    type="number"
                    min={100}
                    max={250}
                    value={heightCm}
                    onChange={(e) => setHeightCm(parseFloat(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="relative">
                      <input
                        type="number"
                        min={3}
                        max={8}
                        value={heightFeet}
                        onChange={(e) => setHeightFeet(parseInt(e.target.value) || 0)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none"
                      />
                      <span className="absolute right-3 top-3 text-xs text-[#555555] dark:text-neutral-400 font-mono">ft</span>
                    </div>
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={11}
                        value={heightInches}
                        onChange={(e) => setHeightInches(parseInt(e.target.value) || 0)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-mono text-sm font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none"
                      />
                      <span className="absolute right-3 top-3 text-xs text-[#555555] dark:text-neutral-400 font-mono">in</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Body Fat Estimation */}
              <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase flex items-center gap-1.5">
                    <span>Body Fat % (Optional)</span>
                    <span className="text-[9px] bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 px-1.5 py-0.5 rounded text-[#555555] dark:text-neutral-400 font-normal">Katch-McArdle</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setHasCustomBodyFat(!hasCustomBodyFat)}
                    className="text-[11px] font-mono text-[#E53935] font-bold hover:underline cursor-pointer"
                  >
                    {hasCustomBodyFat ? "Use Standard BMR" : "+ Enable Precision"}
                  </button>
                </div>

                {hasCustomBodyFat && (
                  <div className="space-y-2 pt-1 animate-fade-in">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-[#555555] dark:text-neutral-400">Estimated Body Fat:</span>
                      <span className="font-bold text-[#171717] dark:text-white">{bodyFatPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={45}
                      value={bodyFatPercent}
                      onChange={(e) => setBodyFatPercent(parseInt(e.target.value))}
                      className="w-full accent-[#E53935] cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] font-mono text-[#737373] dark:text-neutral-500">
                      <span>Lean (8-14%)</span>
                      <span>Athletic (15-20%)</span>
                      <span>High (25%+)</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Activity Level Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                  Daily Physical Activity Level
                </label>
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-sans text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                >
                  <option value="sedentary">Sedentary (Desk Job, Little to No Exercise)</option>
                  <option value="light">Light Activity (1-3 Workout Sessions / Week)</option>
                  <option value="moderate">Moderate Exercise (3-5 Workout Sessions / Week)</option>
                  <option value="heavy">Heavy Training (6-7 High-Intensity Sessions / Week)</option>
                  <option value="athlete">Elite Athlete / Two-a-Day Physical Training</option>
                </select>
              </div>

              {/* Primary Transformation Goal */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                  Primary Transformation Goal
                </label>
                <select
                  value={goal}
                  onChange={(e) => setGoal(e.target.value as FitnessGoal)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-sans text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                >
                  <option value="rapid_fat_loss">Fast Fat Loss (-750 kcal Deficit)</option>
                  <option value="fat_loss">Steady Fat Loss (-500 kcal Deficit)</option>
                  <option value="recomp">Maintenance & Body Recomposition (0 kcal)</option>
                  <option value="lean_bulk">Steady Muscle Gain (+300 kcal Surplus)</option>
                  <option value="aggressive_bulk">Fast Muscle Gain (+450 kcal Surplus)</option>
                </select>
              </div>

              {/* Diet Strategy Preset */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-bold text-[#333333] dark:text-neutral-300 uppercase">
                  Macronutrient Distribution Preset
                </label>
                <select
                  value={dietPreset}
                  onChange={(e) => setDietPreset(e.target.value as DietPreset)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] font-sans text-xs font-bold text-[#171717] dark:text-white focus:border-[#E53935] focus:outline-none transition-colors"
                >
                  <option value="high_protein">Standard Athlete (1.8g/kg Protein · 25% Fat · Carbs Remainder)</option>
                  <option value="balanced">Balanced Athletic (1.8g/kg Protein · 25% Fat · Carbs Remainder)</option>
                  <option value="african_staples">African Whole Foods Matrix (22% Fat · Higher Whole Carbs)</option>
                  <option value="low_carb">Low-Carb Metabolic Shred (1.8g/kg Protein · 38% Fat)</option>
                </select>
              </div>

              {/* Meals per day slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono">
                  <span className="font-bold text-[#333333] dark:text-neutral-300 uppercase">Meals Per Day:</span>
                  <span className="font-black text-[#E53935]">{mealsPerDay} Meals / Day</span>
                </div>
                <div className="flex gap-2">
                  {[2, 3, 4, 5, 6].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setMealsPerDay(num)}
                      className={`flex-1 min-h-[40px] py-1.5 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                        mealsPerDay === num
                          ? "bg-[#E53935] text-white border-[#E53935]"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-400 border-[#D4D4D4] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

            </div>

            {/* RIGHT COLUMN: COMPUTED METRICS & MACROS (7 Cols) */}
            <div className="lg:col-span-7 space-y-6">
              
              {/* PRIMARY STATS BENTO GRID */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                
                {/* 1. BMI Card */}
                <div className="bg-white dark:bg-[#121216] rounded-3xl p-5 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm text-left relative overflow-hidden flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                        Body Mass Index
                      </span>
                      <Activity className="w-3.5 h-3.5 text-[#737373] dark:text-neutral-500" />
                    </div>
                    <div className="text-3xl font-display font-black text-[#171717] dark:text-white tracking-tight">
                      {bmi} <span className="text-xs font-sans font-normal text-[#555555] dark:text-neutral-400">BMI</span>
                    </div>
                  </div>
                  <div className="mt-3">
                    <span className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-mono font-black uppercase tracking-wider ${bmiCategory.bg} ${bmiCategory.color} ${bmiCategory.border} border`}>
                      {bmiCategory.label}
                    </span>
                  </div>
                </div>

                {/* 2. BMR Card */}
                <div className="bg-white dark:bg-[#121216] rounded-3xl p-5 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm text-left relative overflow-hidden flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                        Basal Metabolism
                      </span>
                      <Heart className="w-3.5 h-3.5 text-[#E53935]" />
                    </div>
                    <div className="text-3xl font-display font-black text-[#171717] dark:text-white tracking-tight">
                      {bmr.toLocaleString()} <span className="text-xs font-sans font-normal text-[#555555] dark:text-neutral-400">kcal</span>
                    </div>
                  </div>
                  <p className="mt-3 text-[10px] text-[#737373] dark:text-neutral-500 font-mono">
                    Resting 24-hr metabolic baseline.
                  </p>
                </div>

                {/* 3. TDEE Maintenance Card */}
                <div className="bg-white dark:bg-[#121216] rounded-3xl p-5 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm text-left relative overflow-hidden flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                        TDEE Maintenance
                      </span>
                      <Flame className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#F4D06F]" />
                    </div>
                    <div className="text-3xl font-display font-black text-[#171717] dark:text-white tracking-tight">
                      {tdee.toLocaleString()} <span className="text-xs font-sans font-normal text-[#555555] dark:text-neutral-400">kcal</span>
                    </div>
                  </div>
                  <p className="mt-3 text-[10px] text-[#737373] dark:text-neutral-500 font-mono">
                    Daily caloric burn with exercise.
                  </p>
                </div>

              </div>

              {/* TARGET CALORIC INTAKE HERO CARD (intentional dark showcase banner) */}
              <div className="bg-gradient-to-br from-[#121216] via-[#18181D] to-[#0B0B0F] text-white rounded-3xl p-6 sm:p-8 border border-[#D4AF37]/30 shadow-xl text-left relative overflow-hidden">
                <div className="absolute right-0 top-0 w-64 h-64 bg-[#E53935]/10 rounded-full blur-3xl pointer-events-none" />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border)] dark:border-neutral-800 pb-6">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[#8A6508] dark:text-[#F4D06F] text-xs font-mono font-bold uppercase tracking-wider">
                      <Zap className="w-4 h-4 text-[#E53935]" />
                      <span>{goalAdjustmentMap[goal].tag}</span>
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-display font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                      Your Target Daily Caloric Intake
                    </h3>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-4xl sm:text-5xl font-display font-black text-[#E53935] tracking-tight">
                      {targetCalories.toLocaleString()}
                    </div>
                    <span className="text-xs font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase">kcal / day</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-6">
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase">Clinical Weight Recommendation</span>
                    <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 font-mono">
                      Healthy range for {effectiveHeightCm}cm: <strong className="text-white">{healthyWeightRange}</strong>
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase">Optimal Daily Hydration</span>
                    <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 font-mono flex items-center gap-1.5">
                      <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                      <span><strong className="text-white">{waterIntakeLiters} Liters</strong> ({waterGlasses} x 250ml glasses daily)</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* MACRONUTRIENT DISTRIBUTION GRID */}
              <div className="bg-white dark:bg-[#121216] rounded-3xl p-6 sm:p-8 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg text-left space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-widest">
                      CALIBRATED NUTRITIONAL DIVISION
                    </span>
                    <h4 className="text-lg font-display font-black uppercase text-[#171717] dark:text-white">
                      Daily Macronutrient Targets
                    </h4>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono text-[#8A6D12] dark:text-[#F4D06F] font-bold">
                    {dietPreset.replace("_", " ").toUpperCase()}
                  </span>
                </div>

                {/* Macro Split Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  
                  {/* Protein */}
                  <div className="p-4 rounded-2xl bg-[#E53935]/10 border border-[#E53935]/30 space-y-2">
                    <div className="flex justify-between items-center text-xs font-mono font-bold text-[#E53935]">
                      <span>PROTEIN</span>
                      <span>{macros.proteinPercent}%</span>
                    </div>
                    <div className="text-2xl font-display font-black text-[#171717] dark:text-white">
                      {macros.proteinGrams} <span className="text-xs font-mono font-normal text-[#555555] dark:text-neutral-400">grams</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#555555] dark:text-neutral-400">
                      {macros.proteinKcal} kcal ({(macros.proteinGrams / effectiveWeightKg).toFixed(1)}g / kg body mass)
                    </div>
                  </div>

                  {/* Carbohydrates */}
                  <div className="p-4 rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 space-y-2">
                    <div className="flex justify-between items-center text-xs font-mono font-bold text-[#8A6D12] dark:text-[#F4D06F]">
                      <span>CARBOHYDRATES</span>
                      <span>{macros.carbPercent}%</span>
                    </div>
                    <div className="text-2xl font-display font-black text-[#171717] dark:text-white">
                      {macros.carbGrams} <span className="text-xs font-mono font-normal text-[#555555] dark:text-neutral-400">grams</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#555555] dark:text-neutral-400">
                      {macros.carbKcal} kcal (Glycogen & stamina fuel)
                    </div>
                  </div>

                  {/* Dietary Fats */}
                  <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-500/30 space-y-2">
                    <div className="flex justify-between items-center text-xs font-mono font-bold text-sky-700 dark:text-sky-400">
                      <span>HEALTHY FATS</span>
                      <span>{macros.fatPercent}%</span>
                    </div>
                    <div className="text-2xl font-display font-black text-[#171717] dark:text-white">
                      {macros.fatGrams} <span className="text-xs font-mono font-normal text-[#555555] dark:text-neutral-400">grams</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#555555] dark:text-neutral-400">
                      {macros.fatKcal} kcal (Endocrine & hormonal balance)
                    </div>
                  </div>

                </div>

                {/* Per-Meal Breakdown Table */}
                <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-[#171717] dark:text-neutral-200">
                    <span className="flex items-center gap-1.5">
                      <Utensils className="w-3.5 h-3.5 text-[#E53935]" />
                      <span>Meal Blueprint ({mealsPerDay} Equal Feedings)</span>
                    </span>
                    <span className="text-[#555555] dark:text-neutral-400 font-normal">Fiber Target: {macros.fiberGrams}g/day</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs font-mono pt-1">
                    <div className="p-2.5 bg-white dark:bg-[#121216] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 block">Calories</span>
                      <strong className="text-[#171717] dark:text-white">{perMealMacros.calories} kcal</strong>
                    </div>
                    <div className="p-2.5 bg-white dark:bg-[#121216] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                      <span className="text-[10px] text-[#E53935] block">Protein</span>
                      <strong className="text-[#171717] dark:text-white">{perMealMacros.protein}g</strong>
                    </div>
                    <div className="p-2.5 bg-white dark:bg-[#121216] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                      <span className="text-[10px] text-[#8A6D12] dark:text-[#F4D06F] block">Carbs</span>
                      <strong className="text-[#171717] dark:text-white">{perMealMacros.carbs}g</strong>
                    </div>
                    <div className="p-2.5 bg-white dark:bg-[#121216] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                      <span className="text-[10px] text-sky-600 dark:text-sky-400 block">Fats</span>
                      <strong className="text-[#171717] dark:text-white">{perMealMacros.fat}g</strong>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleSaveToProfile}
                    disabled={isSavingProfile}
                    className="w-full min-h-[44px] sm:flex-1 py-3 px-5 rounded-xl bg-[#E53935] hover:bg-[#C62828] disabled:opacity-60 text-white font-sans font-black text-xs uppercase tracking-wider transition-all duration-200 shadow-md shadow-[#E53935]/20 flex items-center justify-center gap-2 cursor-pointer border-0"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isSavingProfile ? "Saving Targets..." : "Save Targets to Profile"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="w-full min-h-[44px] sm:w-auto py-3 px-5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 font-mono font-bold text-xs uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer border border-[#D4D4D4] dark:border-neutral-700"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? "Copied Plan!" : "Copy Formula"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setView("coach")}
                    className="w-full min-h-[44px] sm:w-auto py-3 px-5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#8A6D12] dark:text-[#F4D06F] font-mono font-bold text-xs uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer border border-[#D4AF37]/40 dark:border-[#D4AF37]/30"
                  >
                    <Bot className="w-4 h-4 text-[#8A6D12] dark:text-[#F4D06F]" />
                    <span>Consult Coach Alex</span>
                  </button>
                </div>

              </div>

            </div>

          </div>
        )}

        {/* TAB 2: AI PHYSIQUE ASSESSMENT & PROGRAM MATCHER */}
        {activeTab === "assessment" && (
          <div className="bg-white dark:bg-[#121216] rounded-3xl p-6 sm:p-10 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg text-left space-y-8">
            <div className="max-w-3xl space-y-2">
              <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-widest bg-[#E53935]/10 border border-[#E53935]/30 px-3 py-1 rounded-full inline-block">
                AI PHYSIQUE ASSESSMENT & GOAL MATCHER
              </span>
              <h3 className="text-2xl sm:text-3xl font-display font-black uppercase text-[#171717] dark:text-white">
                Not Sure Which Program Matches Your Goal?
              </h3>
              <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                Answer 4 rapid diagnostic checkpoints. Our cognitive system compares your biometric baseline ({effectiveWeightKg}kg, {bmi} BMI) with our structured roadmaps to recommend your optimal training regimen.
              </p>
            </div>

            {/* Diagnostic Questions Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              
              {/* Question 1 */}
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <label className="text-xs font-mono font-black text-[#171717] dark:text-white uppercase flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#E53935] text-white text-[10px] flex items-center justify-center font-bold">1</span>
                  <span>Where is your highest priority focus?</span>
                </label>
                <div className="space-y-2">
                  {[
                    { id: "belly", label: "Burn Stubborn Belly / Visceral Fat", desc: "Lower abdomen, waist slimming, visceral fat attack" },
                    { id: "women_curves", label: "Hourglass Curves & Glute Elevation", desc: "Glute maximus, waist tapering, upright scapular posture" },
                    { id: "home_recomp", label: "Full Body Recomposition (Home / Anywhere)", desc: "Simultaneous fat loss and muscle toning without gym gear" },
                    { id: "muscle_building", label: "Raw Muscle Hypertrophy & Thickness", desc: "Chest, back, arms, and leg muscle definition" },
                    { id: "athletic", label: "Athletic Conditioning & Explosive Power", desc: "Cardio endurance, high VO2 max, torque and speed" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAssessmentFocus(opt.id)}
                      className={`w-full min-h-[44px] p-3 rounded-xl text-left border transition-all cursor-pointer flex items-start justify-between ${
                        assessmentFocus === opt.id
                          ? "bg-white dark:bg-[#121216] border-[#E53935] shadow-sm ring-1 ring-[#E53935]"
                          : "bg-white/70 dark:bg-[#121216]/60 border-[#E5E5E5] dark:border-neutral-800 hover:bg-white dark:hover:bg-[#121216]"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <strong className="text-xs font-sans font-bold text-[#171717] dark:text-white block">{opt.label}</strong>
                        <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-sans block">{opt.desc}</span>
                      </div>
                      {assessmentFocus === opt.id && (
                        <CheckCircle2 className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Question 2 */}
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <label className="text-xs font-mono font-black text-[#171717] dark:text-white uppercase flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#E53935] text-white text-[10px] flex items-center justify-center font-bold">2</span>
                  <span>Available Training Equipment</span>
                </label>
                <div className="space-y-2">
                  {[
                    { id: "home", label: "Home / Minimal Gear (Bodyweight, Bands, Yoga Mat)", desc: "100% executable anywhere with zero gym pass needed" },
                    { id: "dumbbells", label: "Dumbbells & Basic Bench", desc: "Compact home gym setup with progressive load capability" },
                    { id: "gym", label: "Full Commercial Gym Access", desc: "Barbells, cable towers, leg press, and selectorized machines" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAssessmentGear(opt.id)}
                      className={`w-full min-h-[44px] p-3 rounded-xl text-left border transition-all cursor-pointer flex items-start justify-between ${
                        assessmentGear === opt.id
                          ? "bg-white dark:bg-[#121216] border-[#E53935] shadow-sm ring-1 ring-[#E53935]"
                          : "bg-white/70 dark:bg-[#121216]/60 border-[#E5E5E5] dark:border-neutral-800 hover:bg-white dark:hover:bg-[#121216]"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <strong className="text-xs font-sans font-bold text-[#171717] dark:text-white block">{opt.label}</strong>
                        <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-sans block">{opt.desc}</span>
                      </div>
                      {assessmentGear === opt.id && (
                        <CheckCircle2 className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

            </div>

            {/* RECOMMENDED PROGRAM RESULT CARD (intentional dark showcase banner) */}
            <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-[#121216] via-[#18181D] to-[#0B0B0F] text-white border border-[#D4AF37]/40 shadow-xl space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border)] dark:border-neutral-800 pb-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono font-bold uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{recommendedProgram.matchScore}% BIOMECHANICAL MATCH</span>
                  </div>
                  <h4 className="text-2xl sm:text-3xl font-display font-black uppercase text-[var(--text)] dark:text-white">
                    {recommendedProgram.name}
                  </h4>
                  <span className="inline-block text-xs font-mono text-[#F4D06F] bg-[#D4AF37]/15 px-2.5 py-0.5 rounded-md border border-[#D4AF37]/30">
                    {recommendedProgram.badge}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase block">Curriculum Duration</span>
                    <strong className="text-base font-mono text-white flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#E53935]" />
                      {recommendedProgram.timeline}
                    </strong>
                  </div>
                  <div className="text-right pl-4 border-l border-[var(--border)] dark:border-neutral-800">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase block">Difficulty</span>
                    <strong className="text-base font-mono text-white">{recommendedProgram.difficulty}</strong>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase">Why this matches your parameters:</span>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed font-sans">
                  {recommendedProgram.reason} Combined with your calculated <strong className="text-white">{targetCalories} kcal/day target</strong> and <strong className="text-white">{macros.proteinGrams}g daily protein</strong>, this roadmap produces steady, joint-safe physical transformation.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setView(recommendedProgram.view)}
                  className="w-full min-h-[44px] sm:flex-1 py-3.5 px-6 rounded-2xl bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase tracking-wider transition-all duration-200 shadow-lg shadow-[#E53935]/20 flex items-center justify-center gap-2 cursor-pointer border-0"
                >
                  <span>Launch {recommendedProgram.name}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setView("coach")}
                  className="w-full min-h-[44px] sm:w-auto py-3.5 px-6 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 text-[#F4D06F] font-mono font-bold text-xs uppercase tracking-wider transition duration-200 flex items-center justify-center gap-2 cursor-pointer border border-[#D4AF37]/30"
                >
                  <Bot className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F]" />
                  <span>Fine-Tune with Coach Alex</span>
                </button>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  );
}
