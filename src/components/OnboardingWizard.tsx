import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { 
  Dumbbell, CheckCircle2, ChevronRight, ChevronLeft, Target, Scale, Ruler, 
  MapPin, Calendar, Compass, User, Clock, ShieldAlert, Heart, Settings
} from "lucide-react";
import { formatAthleteHandle } from "../utils/username";
import {
  calculateNutritionProfile,
  inferGoalFromFitnessGoals,
  NATURAL_STAPLE_FOODS
} from "../utils/nutritionCalculator";
import type { NutritionGoalKey } from "../types";

export default function OnboardingWizard() {
  const { user, completeOnboarding, replaceView } = useApp();
  const [step, setStep] = useState(1);
  const totalSteps = 6;

  // Scroll to top smoothly whenever onboarding step changes
  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // Onboarding states
  const [gender, setGender] = useState("Male");
  const [age, setAge] = useState("25");
  const [fitnessGoals, setFitnessGoals] = useState("Body Recomposition");
  const [weight, setWeight] = useState("80");
  const [targetWeight, setTargetWeight] = useState("72");
  const [height, setHeight] = useState("175");
  const [activityLevel, setActivityLevel] = useState("Moderately Active");
  const [workoutExperience, setWorkoutExperience] = useState("Beginner");
  const [availableEquipment, setAvailableEquipment] = useState("Full Gym");
  const [dietaryPreference, setDietaryPreference] = useState("Nigerian/African");
  const [foodAllergies, setFoodAllergies] = useState("None");
  const [healthRestrictions, setHealthRestrictions] = useState("None");
  const [dailySchedule, setDailySchedule] = useState("Desk Job");
  const [wakeUpTime, setWakeUpTime] = useState("06:00 AM");
  const [bedTime, setBedTime] = useState("10:00 PM");
  const [countryRegion, setCountryRegion] = useState("Nigeria");
  const [availableDays, setAvailableDays] = useState(4);
  const [trainingLocation, setTrainingLocation] = useState<"Home" | "Gym">("Gym");
  const [absWorkoutPreference, setAbsWorkoutPreference] = useState<"dedicated_day" | "cardio_abs" | "leg_day" | "smart_adaptive">("smart_adaptive");
  const [stapleFoods, setStapleFoods] = useState<string[]>(["rice", "beans", "eggs", "chicken", "vegetables"]);
  const [mealsPerDay, setMealsPerDay] = useState<number>(3);
  const [nutritionGoalOverride, setNutritionGoalOverride] = useState<NutritionGoalKey | null>(null);

  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const liveNutritionProfile = React.useMemo(
    () =>
      calculateNutritionProfile({
        weightKg: parseFloat(weight) || 75,
        heightCm: parseFloat(height) || 175,
        age: parseInt(age, 10) || 25,
        gender,
        activityLevel,
        goal: nutritionGoalOverride || inferGoalFromFitnessGoals(fitnessGoals),
        fitnessGoals,
        stapleFoods,
        mealsPerDay
      }),
    [weight, height, age, gender, activityLevel, nutritionGoalOverride, fitnessGoals, stapleFoods, mealsPerDay]
  );

  const toggleStapleFood = (foodId: string) => {
    setStapleFoods((prev) =>
      prev.includes(foodId) ? prev.filter((item) => item !== foodId) : [...prev, foodId]
    );
  };

  const validateStep = (currentStep: number): boolean => {
    const newErrors: Record<string, string> = { ...errors };

    if (currentStep === 1) {
      const parsedAge = parseInt(age);
      if (!age || isNaN(parsedAge) || parsedAge < 12 || parsedAge > 100) {
        newErrors.age = "Age must be between 12 and 100.";
      } else {
        delete newErrors.age;
      }
      if (!countryRegion.trim()) {
        newErrors.countryRegion = "Country/Region is required.";
      } else {
        delete newErrors.countryRegion;
      }
    }

    if (currentStep === 3) {
      const parsedWeight = parseFloat(weight);
      const parsedTargetWeight = parseFloat(targetWeight);
      const parsedHeight = parseFloat(height);

      if (!weight || isNaN(parsedWeight) || parsedWeight < 30 || parsedWeight > 250) {
        newErrors.weight = "Weight must be 30-250 kg.";
      } else {
        delete newErrors.weight;
      }
      if (!targetWeight || isNaN(parsedTargetWeight) || parsedTargetWeight < 30 || parsedTargetWeight > 250) {
        newErrors.targetWeight = "Target weight must be 30-250 kg.";
      } else {
        delete newErrors.targetWeight;
      }
      if (!height || isNaN(parsedHeight) || parsedHeight < 100 || parsedHeight > 250) {
        newErrors.height = "Height must be 100-250 cm.";
      } else {
        delete newErrors.height;
      }
    }

    if (currentStep === 5) {
      if (!wakeUpTime.trim()) {
        newErrors.wakeUpTime = "Wake up time is required.";
      } else {
        delete newErrors.wakeUpTime;
      }
      if (!bedTime.trim()) {
        newErrors.bedTime = "Bed time is required.";
      } else {
        delete newErrors.bedTime;
      }
    }

    setErrors(newErrors);
    
    // Check if there are any errors for the fields in this step
    if (currentStep === 1 && (newErrors.age || newErrors.countryRegion)) return false;
    if (currentStep === 3 && (newErrors.weight || newErrors.targetWeight || newErrors.height)) return false;
    if (currentStep === 5 && (newErrors.wakeUpTime || newErrors.bedTime)) return false;

    return true;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      if (step < totalSteps) setStep(prev => prev + 1);
    }
  };

  const handleBack = () => {
    if (step > 1) setStep(prev => prev - 1);
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      try {
        localStorage.setItem("fit_athlete_fitness_level", workoutExperience.toLowerCase());
        localStorage.setItem("fit_user_fitness_level", workoutExperience.toLowerCase());
        localStorage.setItem("fit_onboarding_completed_any", "true");
        if (user?.uid) {
          localStorage.setItem(`fit_onboarding_completed_${user.uid}`, "true");
        }
      } catch (e) {}
      await completeOnboarding({
        gender,
        age: parseInt(age) || 25,
        fitnessGoals: fitnessGoals || "Fat Loss & Definition",
        weight: weight ? parseFloat(weight) : 75,
        targetWeight: targetWeight ? parseFloat(targetWeight) : undefined,
        height: height ? parseFloat(height) : 175,
        activityLevel,
        workoutExperience,
        fitnessLevel: workoutExperience as any,
        availableEquipment,
        dietaryPreference,
        foodAllergies,
        healthRestrictions,
        dailySchedule,
        wakeUpTime,
        bedTime,
        countryRegion,
        availableDays,
        trainingLocation,
        absWorkoutPreference,
        nutritionProfile: liveNutritionProfile
      });
      replaceView("challenges");
    } catch (err) {
      console.warn("Onboarding sync completed with local cache, proceeding to Challenges Hub:", err);
      replaceView("challenges");
    } finally {
      setSaving(false);
    }
  };

  const handleSkipOnboarding = async () => {
    setSaving(true);
    try {
      try {
        localStorage.setItem("fit_onboarding_completed_any", "true");
        if (user?.uid) {
          localStorage.setItem(`fit_onboarding_completed_${user.uid}`, "true");
        }
      } catch (e) {}
      await completeOnboarding({
        gender,
        workoutExperience,
        fitnessLevel: workoutExperience as any,
        trainingLocation,
        absWorkoutPreference,
        nutritionProfile: liveNutritionProfile
      });
    } catch (err) {
      console.warn("Skip onboarding soft save:", err);
    } finally {
      setSaving(false);
      replaceView("challenges");
    }
  };

  const progressPercent = (step / totalSteps) * 100;

  return (
    <div className="min-h-screen bg-transparent text-[#171717] dark:text-white flex flex-col justify-center items-center px-4 py-8">
      
      {/* Container Card */}
      <div id="onboarding_wizard_container" className="max-w-xl w-full bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-8 shadow-xl dark:shadow-2xl relative overflow-hidden transition-all duration-300">
        
        {/* Background Ambient Glow */}
        <div id="glow_effects" className="absolute -top-32 -left-32 w-64 h-64 bg-[#E53935]/10 dark:bg-[#E53935]/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-64 h-64 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Progress Header */}
        <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
          <div className="flex items-center gap-2">
            <Dumbbell className="w-5 h-5 text-[#E53935]" />
            <span className="text-sm font-black text-[#171717] dark:text-white uppercase font-mono tracking-wider">
              ALEXFITNESSHUB ONBOARDING
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#F4D06F]">
              STEP {step} OF {totalSteps}
            </span>
            <button
              type="button"
              onClick={handleSkipOnboarding}
              disabled={saving}
              className="text-[11px] font-mono font-bold text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition-colors uppercase tracking-wider underline cursor-pointer disabled:opacity-50 py-1"
            >
              Skip to Dashboard
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="w-full h-1.5 bg-[#EAEAEA] dark:bg-[#18181D] rounded-full mb-8 overflow-hidden">
          <div 
            className="h-full bg-gradient-to-r from-[#E53935] to-[#D4AF37] rounded-full transition-all duration-300" 
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Step Contents */}
        <div className="min-h-[340px] flex flex-col justify-center">
          
          {/* STEP 1: GENDER, AGE, REGION, SCHEDULE */}
          {step === 1 && (
            <div id="onboarding_step_1" className="space-y-5 animate-fade-in text-left">
              <div className="space-y-2">
                {user && (
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#E53935]">
                    Welcome, {formatAthleteHandle(user)}
                  </p>
                )}
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <User className="w-5 h-5 text-[#E53935]" /> Tell Us About Yourself
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  We collect this basic biochemical info to customize your baseline resting energy budgets and regional food plans.
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2">Gender</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-1 focus:ring-[#E53935] focus:outline-none font-bold"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Non-Binary">Non-Binary</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="onboarding-age-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2">Age (years)</label>
                    <div className="relative">
                      <input
                        id="onboarding-age-input"
                        type="number"
                        min="12"
                        max="100"
                        value={age}
                        onChange={(e) => {
                          setAge(e.target.value);
                          const parsed = parseInt(e.target.value);
                          if (!e.target.value || isNaN(parsed) || parsed < 12 || parsed > 100) {
                            setErrors(prev => ({ ...prev, age: "Age must be between 12 and 100." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.age;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.age}
                        aria-describedby={errors.age ? "onboarding-age-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                          errors.age
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : age && parseInt(age) >= 12 && parseInt(age) <= 100
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                        placeholder="25"
                      />
                      {age && parseInt(age) >= 12 && parseInt(age) <= 100 && !errors.age && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.age && (
                      <p id="onboarding-age-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.age}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                  <div>
                    <label htmlFor="onboarding-country-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2">Country / Region</label>
                    <div className="relative">
                      <input
                        id="onboarding-country-input"
                        type="text"
                        value={countryRegion}
                        onChange={(e) => {
                          setCountryRegion(e.target.value);
                          if (!e.target.value.trim()) {
                            setErrors(prev => ({ ...prev, countryRegion: "Country/Region is required." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.countryRegion;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.countryRegion}
                        aria-describedby={errors.countryRegion ? "onboarding-country-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-bold focus:outline-none transition ${
                          errors.countryRegion
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : countryRegion.trim()
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                        placeholder="Nigeria"
                      />
                      {countryRegion.trim() && !errors.countryRegion && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.countryRegion && (
                      <p id="onboarding-country-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.countryRegion}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2">Daily Work Schedule</label>
                    <select
                      value={dailySchedule}
                      onChange={(e) => setDailySchedule(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:ring-1 focus:ring-[#E53935] focus:outline-none"
                    >
                      <option value="Desk Job">Desk Job (Sedentary)</option>
                      <option value="Active Job">Active Job (On Feet)</option>
                      <option value="Heavy Labor">Heavy Labor (Severe Strain)</option>
                      <option value="Shift Work">Shift Work / Student</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: STAGE-GOALS & OBJECTIVES */}
          {step === 2 && (
            <div id="onboarding_step_2" className="space-y-4 animate-fade-in text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Target className="w-5 h-5 text-[#E53935]" /> Select Your Core Objective
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Choose from our list of supported goal models. Weekly routines are engineered around this target.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                {[
                  { tag: "Fat Loss", label: "Fat Loss", desc: "Aggressive calorie deficits and high cardio prioritization." },
                  { tag: "Weight Loss", label: "Weight Loss", desc: "Safe, progressive drop in scale metrics." },
                  { tag: "Weight Gain", label: "Weight Gain", desc: "Calorie surplus focusing on size and skeletal force." },
                  { tag: "Muscle Gain", label: "Muscle Gain", desc: "For hypertrophic focus on targeted muscular tissues." },
                  { tag: "Lean Muscle Building", label: "Lean Muscle Building", desc: "Clean bulking protocols to minimize fat accumulation." },
                  { tag: "Body Recomposition", label: "Body Recomposition", desc: "Simultaneous fat reduction and muscle amplification." },
                  { tag: "Strength Building", label: "Strength Building", desc: "High intensity compound sets & long rest frames." },
                  { tag: "Endurance Improvement", label: "Endurance Improvement", desc: "Cardiovascular thresholds, lactate threshold expansion." },
                  { tag: "General Fitness", label: "General Fitness", desc: "Consistent general physical health and heart safety." }
                ].map(item => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => setFitnessGoals(item.tag)}
                    className={`min-h-[48px] p-2.5 text-left rounded-xl border transition-all text-xs cursor-pointer ${
                      fitnessGoals === item.tag
                        ? "border-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#171717] dark:text-white font-extrabold"
                        : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 hover:border-[#D4D4D4] dark:hover:border-neutral-700"
                    }`}
                  >
                    <div className="font-bold">{item.label}</div>
                    <div className="text-[10px] text-[#555555] dark:text-neutral-400 mt-0.5 leading-snug">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STEP 3: METRIC ANTHROPOMETRY */}
          {step === 3 && (
            <div id="onboarding_step_3" className="space-y-5 animate-fade-in text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Scale className="w-5 h-5 text-[#E53935]" /> Body Metrics Definition
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  We use weight and heights to establish metabolic coefficients and targets.
                </p>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="onboarding-weight-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <Scale className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" /> Weight (KG)
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-weight-input"
                        type="number"
                        step="0.1"
                        value={weight}
                        onChange={(e) => {
                          setWeight(e.target.value);
                          const parsed = parseFloat(e.target.value);
                          if (!e.target.value || isNaN(parsed) || parsed < 30 || parsed > 250) {
                            setErrors(prev => ({ ...prev, weight: "Weight must be 30-250 kg." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.weight;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.weight}
                        aria-describedby={errors.weight ? "onboarding-weight-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                          errors.weight
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : weight && parseFloat(weight) >= 30 && parseFloat(weight) <= 250
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                      />
                      {weight && parseFloat(weight) >= 30 && parseFloat(weight) <= 250 && !errors.weight && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.weight && (
                      <p id="onboarding-weight-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.weight}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="onboarding-target-weight-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                      <Target className="w-3.5 h-3.5 text-[#E53935]" /> Target Weight (KG)
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-target-weight-input"
                        type="number"
                        step="0.1"
                        value={targetWeight}
                        onChange={(e) => {
                          setTargetWeight(e.target.value);
                          const parsed = parseFloat(e.target.value);
                          if (!e.target.value || isNaN(parsed) || parsed < 30 || parsed > 250) {
                            setErrors(prev => ({ ...prev, targetWeight: "Target weight must be 30-250 kg." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.targetWeight;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.targetWeight}
                        aria-describedby={errors.targetWeight ? "onboarding-target-weight-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                          errors.targetWeight
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : targetWeight && parseFloat(targetWeight) >= 30 && parseFloat(targetWeight) <= 250
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                      />
                      {targetWeight && parseFloat(targetWeight) >= 30 && parseFloat(targetWeight) <= 250 && !errors.targetWeight && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.targetWeight && (
                      <p id="onboarding-target-weight-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.targetWeight}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="onboarding-height-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Ruler className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" /> Standing Height (CM)
                  </label>
                  <div className="relative">
                    <input
                      id="onboarding-height-input"
                      type="number"
                      value={height}
                      onChange={(e) => {
                        setHeight(e.target.value);
                        const parsed = parseFloat(e.target.value);
                        if (!e.target.value || isNaN(parsed) || parsed < 100 || parsed > 250) {
                          setErrors(prev => ({ ...prev, height: "Height must be 100-250 cm." }));
                        } else {
                          setErrors(prev => {
                            const copy = { ...prev };
                            delete copy.height;
                            return copy;
                          });
                        }
                      }}
                      aria-invalid={!!errors.height}
                      aria-describedby={errors.height ? "onboarding-height-error" : undefined}
                      className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                        errors.height
                          ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                          : height && parseFloat(height) >= 100 && parseFloat(height) <= 250
                          ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                          : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                      }`}
                    />
                    {height && parseFloat(height) >= 100 && parseFloat(height) <= 250 && !errors.height && (
                      <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                    )}
                  </div>
                  {errors.height && (
                    <p id="onboarding-height-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.height}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: EXPERIENCE, GEAR & INJURIES */}
          {step === 4 && (
            <div id="onboarding_step_4" className="space-y-4 animate-fade-in text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Compass className="w-5 h-5 text-[#E53935]" /> Training & Restrictions Setup
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Tailors physical lift mechanics block according to available equipment and health triggers.
                </p>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Experience Level</label>
                    <select
                      value={workoutExperience}
                      onChange={(e) => setWorkoutExperience(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                    >
                      <option value="Beginner">Beginner (&lt; 1 Year)</option>
                      <option value="Intermediate">Intermediate (1-3 Years)</option>
                      <option value="Advanced">Advanced (3+ Years)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Available Equipment</label>
                    <select
                      value={availableEquipment}
                      onChange={(e) => setAvailableEquipment(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                    >
                      <option value="Full Gym">Full Loaded Gym (Barbell, Cables, Lats)</option>
                      <option value="Dumbbells Only">Dumbbells & Bench Only</option>
                      <option value="Resistance Bands">Resistance Bands Only</option>
                      <option value="Bodyweight Only">Bodyweight Only / Calisthenics</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Training Location</label>
                    <select
                      value={trainingLocation}
                      // @ts-ignore
                      onChange={(e) => setTrainingLocation(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                    >
                      <option value="Gym">Gym</option>
                      <option value="Home">Home Space</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Available Sessions</label>
                    <select
                      value={availableDays}
                      onChange={(e) => setAvailableDays(Number(e.target.value))}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                    >
                      <option value="2">2 Days per Week</option>
                      <option value="3">3 Days per Week</option>
                      <option value="4">4 Days per Week</option>
                      <option value="5">5 Days per Week</option>
                      <option value="6">6 Days per Week</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black hover:text-rose-500 transition text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#E53935]" /> Health Restrictions & Injuries
                  </label>
                  <input
                    type="text"
                    value={healthRestrictions}
                    onChange={(e) => setHealthRestrictions(e.target.value)}
                    className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:ring-1 focus:ring-[#E53935] focus:outline-none"
                    placeholder="None, Knee pain, Shoulder injury, Asthma, lower back pain..."
                  />
                </div>

                {/* Abdominal & Core Training Strategy */}
                <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-[10px] font-black text-[#333333] dark:text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" />
                      Abdominal & Core Workout Strategy
                    </label>
                    <span className="text-[9px] font-mono text-[#8A6D12] dark:text-[#F4D06F] font-bold bg-[#D4AF37]/15 px-2 py-0.5 rounded-md border border-[#D4AF37]/30">
                      Personalized Schedule
                    </span>
                  </div>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        id: "dedicated_day",
                        label: "Specific Abs Day",
                        desc: "Dedicated weekly day focused purely on six-pack & core compression",
                        tag: "Isolated Day"
                      },
                      {
                        id: "cardio_abs",
                        label: "Cardio & Abs Together",
                        desc: "Cardio stamina & high-density abdominal circuit in the same workout",
                        tag: "Cardio Combo"
                      },
                      {
                        id: "leg_day",
                        label: "Leg Days + Abs Finisher",
                        desc: "On leg days, complete core stabilization & abs drills as a post-leg finisher",
                        tag: "Legs + Abs"
                      },
                      {
                        id: "smart_adaptive",
                        label: "Smart Adaptive (Auto)",
                        desc: "Dynamically adjusted according to your primary goal & body biometrics",
                        tag: "Recommended"
                      }
                    ].map(opt => {
                      const isSelected = absWorkoutPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAbsWorkoutPreference(opt.id as any)}
                          className={`min-h-[48px] p-2.5 text-left rounded-xl border transition-all text-xs cursor-pointer flex flex-col justify-between ${
                            isSelected
                              ? "border-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#171717] dark:text-white shadow-2xs font-extrabold ring-1 ring-[#E53935]"
                              : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 hover:border-[#D4D4D4] dark:hover:border-neutral-700"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="font-bold text-[11px]">{opt.label}</span>
                            <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded-md ${
                              isSelected ? "bg-[#E53935] text-white font-bold" : "bg-white dark:bg-[#121216] text-[#555555] dark:text-neutral-400 border border-[#E5E5E5] dark:border-neutral-800 font-semibold"
                            }`}>
                              {opt.tag}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#555555] dark:text-neutral-400 leading-snug">{opt.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: DIET PREFERENCE, ALLERGIES, WAKE UP & BED TIMES */}
          {step === 5 && (
            <div id="onboarding_step_5" className="space-y-4 animate-fade-in text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <Heart className="w-5 h-5 text-[#E53935]" /> Nutrition & Circadian Schedule
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Defines food schedules, sleep targets, and allergen blocks.
                </p>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Dietary Preference</label>
                    <select
                      value={dietaryPreference}
                      onChange={(e) => setDietaryPreference(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                    >
                      <option value="Nigerian/African">Nigerian & African</option>
                      <option value="Standard Mixed">International / Standard</option>
                      <option value="Keto">Keto (Low-Carb High-Fat)</option>
                      <option value="Vegan">Vegan (Plant-based)</option>
                      <option value="Vegetarian">Vegetarian (Egg/Dairy OK)</option>
                      <option value="High Protein">High Protein / Hypertrophy</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5">Food Allergies</label>
                    <input
                      type="text"
                      value={foodAllergies}
                      onChange={(e) => setFoodAllergies(e.target.value)}
                      className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:ring-1 focus:ring-[#E53935] focus:outline-none"
                      placeholder="None, Nuts, Lactose, Gluten..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onboarding-wakeup-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" /> Average Wake Up Time
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-wakeup-input"
                        type="text"
                        value={wakeUpTime}
                        onChange={(e) => {
                          setWakeUpTime(e.target.value);
                          if (!e.target.value.trim()) {
                            setErrors(prev => ({ ...prev, wakeUpTime: "Wake up time is required." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.wakeUpTime;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.wakeUpTime}
                        aria-describedby={errors.wakeUpTime ? "onboarding-wakeup-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                          errors.wakeUpTime
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : wakeUpTime.trim()
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                        placeholder="06:00 AM"
                      />
                      {wakeUpTime.trim() && !errors.wakeUpTime && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.wakeUpTime && (
                      <p id="onboarding-wakeup-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.wakeUpTime}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="onboarding-bedtime-input" className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" /> Average Bed Time
                    </label>
                    <div className="relative">
                      <input
                        id="onboarding-bedtime-input"
                        type="text"
                        value={bedTime}
                        onChange={(e) => {
                          setBedTime(e.target.value);
                          if (!e.target.value.trim()) {
                            setErrors(prev => ({ ...prev, bedTime: "Bed time is required." }));
                          } else {
                            setErrors(prev => {
                              const copy = { ...prev };
                              delete copy.bedTime;
                              return copy;
                            });
                          }
                        }}
                        aria-invalid={!!errors.bedTime}
                        aria-describedby={errors.bedTime ? "onboarding-bedtime-error" : undefined}
                        className={`w-full min-h-[44px] p-2.5 pr-8 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border text-[#171717] dark:text-white font-mono focus:outline-none transition ${
                          errors.bedTime
                            ? "border-rose-500 focus:ring-1 focus:ring-rose-500"
                            : bedTime.trim()
                            ? "border-emerald-500/70 focus:ring-1 focus:ring-emerald-500"
                            : "border-[#D4D4D4] dark:border-neutral-800 focus:ring-1 focus:ring-[#E53935]"
                        }`}
                        placeholder="10:00 PM"
                      />
                      {bedTime.trim() && !errors.bedTime && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      )}
                    </div>
                    {errors.bedTime && (
                      <p id="onboarding-bedtime-error" className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-bold" aria-live="polite">{errors.bedTime}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">Consistency Activity Target Level</label>
                  <select
                    value={activityLevel}
                    onChange={(e) => setActivityLevel(e.target.value)}
                    className="w-full min-h-[44px] p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-bold focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Sedentary">Sedentary (desk job, minimal walk)</option>
                    <option value="Lightly Active">Lightly Active (active errands, 5k steps)</option>
                    <option value="Moderately Active">Moderately Active (exercises 3-4x weekly, 8k steps)</option>
                    <option value="Very Active">Very Active (heavy drills 5x weekly, 12k steps)</option>
                    <option value="Super Active">Super Active (Professional Athlete physical load)</option>
                  </select>
                </div>

                {/* Natural Whole Foods Calibration */}
                <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-[10px] font-black text-[#333333] dark:text-neutral-300 uppercase tracking-wider">
                      Which natural foods do you eat most?
                    </label>
                    <span className="text-[10px] font-mono text-neutral-400">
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
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? "bg-[#E53935] text-white border-[#E53935]"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800 hover:border-[#E53935]/50"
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
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                      Meals Per Day
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[2, 3, 4, 5].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setMealsPerDay(count)}
                          className={`min-h-[40px] rounded-xl text-xs font-black border cursor-pointer ${
                            mealsPerDay === count
                              ? "bg-[#E53935] text-white border-[#E53935]"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                          }`}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider mb-1">
                      Calorie Focus
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        { id: "lose", label: "Lose" },
                        { id: "maintain", label: "Maintain" },
                        { id: "gain", label: "Gain" }
                      ] as const).map((g) => {
                        const active = liveNutritionProfile.goal === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setNutritionGoalOverride(g.id)}
                            className={`min-h-[40px] rounded-xl text-[11px] font-black border cursor-pointer ${
                              active
                                ? "bg-[#E53935] text-white border-[#E53935]"
                                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-800"
                            }`}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Calorie, Macro & Hydration Goal Preview */}
                <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div>
                    <span className="text-[9px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                      Daily Target
                    </span>
                    <span className="text-sm font-black font-mono text-[#E53935]">
                      {liveNutritionProfile.calorieTarget} kcal
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                      Protein
                    </span>
                    <span className="text-sm font-black font-mono">
                      {liveNutritionProfile.proteinTargetG}g
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                      Carbs / Fat
                    </span>
                    <span className="text-xs font-black font-mono">
                      {liveNutritionProfile.carbsTargetG}g / {liveNutritionProfile.fatTargetG}g
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                      Water Goal
                    </span>
                    <span className="text-xs font-black font-mono text-sky-500">
                      {liveNutritionProfile.waterTargetGlasses} glasses
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: AI-PLAN GENERATION COMMENCEMENT */}
          {step === 6 && (
            <div id="onboarding_step_6" className="space-y-5 animate-fade-in text-left">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-[#8A6D12] dark:text-[#D4AF37]" /> Assemble Smart Coach Model
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400">
                  Ready to trigger our server-side engine to construct your customized daily plans, water scheduler and athletic routines!
                </p>
              </div>

              <div id="summary_metrics_box" className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-1.5"><span className="text-[#555555] dark:text-neutral-400 font-mono">FITNESS TARGET:</span><strong className="text-[#8A6D12] dark:text-[#F4D06F] uppercase font-black text-right">{fitnessGoals}</strong></div>
                <div className="flex justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-1.5"><span className="text-[#555555] dark:text-neutral-400 font-mono">BIOMETRICS:</span><strong className="text-[#171717] dark:text-white text-right">{weight} KG &bull; {height} CM (Target: {targetWeight} KG)</strong></div>
                <div className="flex justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-1.5"><span className="text-[#555555] dark:text-neutral-400 font-mono">EQUIPMENT & SPACE:</span><strong className="text-[#171717] dark:text-white text-right">{availableEquipment} ({trainingLocation})</strong></div>
                <div className="flex justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-1.5"><span className="text-[#555555] dark:text-neutral-400 font-mono">DAILY NUTRITION:</span><strong className="text-[#E53935] font-mono text-right">{liveNutritionProfile.calorieTarget} kcal · P {liveNutritionProfile.proteinTargetG}g · {liveNutritionProfile.waterTargetGlasses} glasses</strong></div>
                <div className="flex justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-1.5"><span className="text-[#555555] dark:text-neutral-400 font-mono">STAPLE FOODS ({mealsPerDay} MEALS/DAY):</span><strong className="text-[#171717] dark:text-white text-right capitalize">{stapleFoods.slice(0, 5).join(", ")}{stapleFoods.length > 5 ? ` +${stapleFoods.length - 5}` : ""}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-[#555555] dark:text-neutral-400 font-mono">DAILY REST FRAME:</span><strong className="text-[#E53935] font-mono text-right">{wakeUpTime} - {bedTime}</strong></div>
              </div>
            </div>
          )}

        </div>

        {/* Buttons Nav Footer */}
        <div className="flex gap-3 sm:gap-4 mt-8 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
          {step > 1 && (
            <button
              id="onboarding_btn_back"
              onClick={handleBack}
              disabled={saving}
              className="min-h-[44px] py-3 px-5 border border-[#D4D4D4] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 rounded-xl hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-xs font-bold font-mono uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              BACK
            </button>
          )}

          {step < totalSteps ? (
            <button
              id="onboarding_btn_next"
              onClick={handleNext}
              className="flex-1 min-h-[44px] py-3 bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center justify-center gap-1.5 transition-all shadow cursor-pointer"
            >
              CONTINUE
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              id="onboarding_btn_submit"
              onClick={handleSubmit}
              disabled={saving}
              className="flex-1 min-h-[44px] py-3 bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center justify-center gap-1.5 transition-all shadow-md shadow-red-950/20 cursor-pointer"
            >
              {saving ? "GENERATING COACH BLUEPRINT..." : "LAUNCH PERSONAL FITNESS COACH"}
              <CheckCircle2 className="w-4 h-4 text-[#F4D06F]" />
            </button>
          )}
        </div>

      </div>
    </div>
  );
}
