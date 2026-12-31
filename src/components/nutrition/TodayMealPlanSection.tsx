import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChefHat,
  Clock,
  Globe,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  Wallet,
  X
} from "lucide-react";
import type { NutritionProfile, UserProfile } from "../../types";
import {
  enrichPlanWithLiveNextMeal,
  getLocalDateKey,
  requestCountryMealPlan,
  saveNutritionEntry,
  type CountryMealPlan,
  type NutritionEntry,
  type PlannedMealItem
} from "../../services/nutritionService";
import { getNowTimeContext, resolveUserTimeZone } from "../../services/dateTimeService";
import { FoodPhotoThumb } from "../../utils/foodPhotos";

const QUICK_COUNTRIES = [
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

interface Props {
  uid: string;
  user: UserProfile | null;
  targets: NutritionProfile | null;
  dateKey?: string;
  todayEntries?: NutritionEntry[];
  consumedTotals?: {
    foodCalories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  };
  isWorkoutDay?: boolean;
  workoutTitle?: string;
  onUpdateUserProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onMealLogged: () => Promise<void>;
  onToast: (msg: string) => void;
}

export default function TodayMealPlanSection({
  uid,
  user,
  targets,
  dateKey = getLocalDateKey(),
  todayEntries = [],
  consumedTotals,
  isWorkoutDay = true,
  workoutTitle,
  onUpdateUserProfile,
  onMealLogged,
  onToast
}: Props) {
  const [country, setCountry] = useState(user?.country || user?.countryRegion || "Nigeria");
  const [currency, setCurrency] = useState(user?.currency || (/nigeria/i.test(user?.country || "") ? "NGN" : "NGN"));
  const [budget, setBudget] = useState(user?.foodBudget || "");
  const [dislikes, setDislikes] = useState(user?.foodDislikes || "");
  const [allergies, setAllergies] = useState(user?.foodAllergies || "None");
  const [editingPrefs, setEditingPrefs] = useState(false);

  const [plan, setPlan] = useState<CountryMealPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [loggedIds, setLoggedIds] = useState<string[]>([]);
  const [clockTick, setClockTick] = useState(() => Date.now());

  const userTimeZone = resolveUserTimeZone(user?.timeZone);

  useEffect(() => {
    const id = setInterval(() => setClockTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const loggedTodayBrief = useMemo(
    () =>
      todayEntries
        .filter((e) => e.type === "food")
        .map((e) => ({
          mealSlot: e.mealSlot,
          mealName: e.mealName,
          calories: e.calories || 0,
          proteinG: e.proteinG || 0,
          carbsG: e.carbsG || 0,
          fatG: e.fatG || 0,
        })),
    [todayEntries]
  );

  const remainingTargets = useMemo(() => {
    const base = targets || user?.nutritionProfile;
    const calGoal = Number(base?.calorieTarget) || 2100;
    const pGoal = Number(base?.proteinTargetG) || 140;
    const cGoal = Number(base?.carbsTargetG) || 220;
    const fGoal = Number(base?.fatTargetG) || 65;
    return {
      calories: Math.max(0, Math.round(calGoal - (consumedTotals?.foodCalories || 0))),
      proteinG: Math.max(0, Math.round(pGoal - (consumedTotals?.proteinG || 0))),
      carbsG: Math.max(0, Math.round(cGoal - (consumedTotals?.carbsG || 0))),
      fatG: Math.max(0, Math.round(fGoal - (consumedTotals?.fatG || 0))),
    };
  }, [targets, user?.nutritionProfile, consumedTotals]);

  useEffect(() => {
    setCountry(user?.country || user?.countryRegion || "Nigeria");
    setCurrency(user?.currency || (/nigeria/i.test(user?.country || "") ? "NGN" : "NGN"));
    setBudget(user?.foodBudget || "");
    setDislikes(user?.foodDislikes || "");
    setAllergies(user?.foodAllergies || "None");
  }, [user?.country, user?.countryRegion, user?.currency, user?.foodBudget, user?.foodDislikes, user?.foodAllergies]);

  const fetchPlan = async (forceRegenerate = false) => {
    if (!uid) return;
    setLoading(true);
    setErrorMsg("");
    const res = await requestCountryMealPlan(uid, {
      country,
      currency,
      budget,
      availableFoods: targets?.stapleFoods || user?.nutritionProfile?.stapleFoods || [],
      dislikes,
      allergies,
      targets: targets || null,
      mealsPerDay: targets?.mealsPerDay || user?.nutritionProfile?.mealsPerDay || 3,
      cookingTime: user?.cookingTimeMin || 30,
      cravings: user?.cravings || [],
      dietaryRestrictions: user?.dietaryPreference || "Standard Mixed",
      dateKey,
      forceRegenerate,
      timeZone: userTimeZone,
      loggedToday: loggedTodayBrief,
      remainingTargets,
      isWorkoutDay,
      workoutTitle,
    });
    if (res.ok && res.plan) {
      setPlan(res.plan);
    } else {
      setErrorMsg(res.error || "Could not generate meal plan.");
    }
    setLoading(false);
  };

  useEffect(() => {
    void fetchPlan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, dateKey]);

  // Re-evaluate live Next Meal recommendation when time of day, logged food, or training status changes
  const livePlan = useMemo(() => {
    if (!plan) return null;
    void clockTick;
    return enrichPlanWithLiveNextMeal(plan, {
      timeZone: userTimeZone,
      loggedToday: loggedTodayBrief,
      remainingTargets,
      isWorkoutDay,
      workoutTitle,
    });
  }, [plan, clockTick, userTimeZone, loggedTodayBrief, remainingTargets, isWorkoutDay, workoutTitle]);

  const nowCtx = useMemo(() => {
    void clockTick;
    return getNowTimeContext(userTimeZone);
  }, [clockTick, userTimeZone]);

  const handleSavePrefsAndRefresh = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateUserProfile({
      country: country.trim() || "Nigeria",
      countryRegion: country.trim() || "Nigeria",
      currency: currency.trim() || "NGN",
      foodBudget: budget.trim() || undefined,
      foodDislikes: dislikes.trim() || undefined,
      foodAllergies: allergies.trim() || "None"
    }).catch(() => {});
    setEditingPrefs(false);
    await fetchPlan(true);
    onToast("Meal preferences updated & today's plan refreshed.");
  };

  const handleQuickLogMeal = async (meal: PlannedMealItem) => {
    await saveNutritionEntry(uid, {
      type: "food",
      date: dateKey,
      mealSlot: meal.slot,
      mealName: meal.dishName,
      ingredients: meal.ingredients,
      calories: meal.calories,
      proteinG: meal.proteinG,
      carbsG: meal.carbsG,
      fatG: meal.fatG,
      notes: `${meal.localNote} (${meal.calorieSource})`
    });
    setLoggedIds((prev) => [...prev, meal.id]);
    onToast(`Logged ${meal.dishName} (${meal.calories} kcal ${meal.calorieSource}) to Diary.`);
    await onMealLogged();
  };

  const handleQuickLogNextMeal = async () => {
    const nextMeal = livePlan?.nextMealSuggestion;
    if (!nextMeal) return;
    await saveNutritionEntry(uid, {
      type: "food",
      date: dateKey,
      mealSlot: nextMeal.slot,
      mealName: nextMeal.dishName,
      ingredients: nextMeal.ingredients,
      calories: nextMeal.calories,
      proteinG: nextMeal.proteinG,
      carbsG: nextMeal.carbsG,
      fatG: nextMeal.fatG,
      notes: `${nextMeal.reason}`
    });
    onToast(`Logged ${nextMeal.dishName} (${nextMeal.slot}) to Diary.`);
    await onMealLogged();
  };

  const activePlan = livePlan || plan;

  return (
    <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-[#E10600]" />
            <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
              Today&apos;s Country Meal Plan
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 border border-amber-500/30 text-amber-300">
              {activePlan?.calorieSource || "Estimated"}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1.5 flex-wrap">
            <Globe className="w-3 h-3 text-[var(--text-muted)] dark:text-neutral-400" />
            <span>{country} ({currency})</span>
            {budget && (
              <>
                <span>·</span>
                <Wallet className="w-3 h-3 text-[var(--text-muted)] dark:text-neutral-400" />
                <span>{budget}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditingPrefs((v) => !v)}
            className="min-h-[34px] px-2.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.07] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/15 text-[11px] font-bold text-neutral-200 flex items-center gap-1 cursor-pointer"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Preferences</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchPlan(true)}
            disabled={loading}
            className="min-h-[34px] px-3 rounded-xl bg-[#E10600] hover:bg-red-600 disabled:opacity-50 text-[11px] font-black text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Building..." : "Regenerate Plan"}</span>
          </button>
        </div>
      </div>

      {activePlan?.nextMealSuggestion && (
        <div className="p-3.5 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/30 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#E10600] text-white font-black">
                Next Meal · {activePlan.nextMealSuggestion.slot}
              </span>
              <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-300">
                {nowCtx.localTime} · {isWorkoutDay ? "Workout Day" : "Rest Day"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleQuickLogNextMeal()}
              className="min-h-[30px] px-2.5 rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Utensils className="w-3 h-3" />
              <span>Log Next Meal</span>
            </button>
          </div>
          <div className="flex items-start gap-3">
            <FoodPhotoThumb
              name={activePlan.nextMealSuggestion.dishName}
              className="w-14 h-14 rounded-2xl shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-[var(--text)] dark:text-white">
                {activePlan.nextMealSuggestion.dishName}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
                {activePlan.nextMealSuggestion.reason}
              </p>
              {activePlan.trainingDayNote && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300/90 mt-1">
                  {activePlan.trainingDayNote}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-300">
            <span>
              Remaining today: {remainingTargets.calories} kcal · P{remainingTargets.proteinG}g · C{remainingTargets.carbsG}g · F{remainingTargets.fatG}g
            </span>
            <span className="font-bold text-[var(--text)] dark:text-white tabular-nums">
              Meal: {activePlan.nextMealSuggestion.calories} kcal · P{activePlan.nextMealSuggestion.proteinG} C{activePlan.nextMealSuggestion.carbsG} F{activePlan.nextMealSuggestion.fatG}
            </span>
          </div>
        </div>
      )}

      {editingPrefs && (
        <form
          onSubmit={handleSavePrefsAndRefresh}
          className="p-3.5 rounded-2xl bg-black/50 border border-[var(--border)] dark:border-white/15 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-white">
              Country, Budget & Safety Exclusions
            </span>
            <button
              type="button"
              onClick={() => setEditingPrefs(false)}
              className="text-[var(--text-muted)] dark:text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block mb-1">Country</label>
              <select
                value={country}
                onChange={(e) => {
                  const val = e.target.value;
                  setCountry(val);
                  const found = QUICK_COUNTRIES.find((c) => c.country === val);
                  if (found) setCurrency(found.currency);
                }}
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#16161c] border border-[var(--border)] dark:border-white/15 text-xs text-[var(--text)] dark:text-white"
              >
                {QUICK_COUNTRIES.map((c) => (
                  <option key={c.country} value={c.country}>
                    {c.country}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block mb-1">Currency</label>
              <input
                type="text"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                maxLength={8}
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#16161c] border border-[var(--border)] dark:border-white/15 text-xs text-[var(--text)] dark:text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block mb-1">Daily/Weekly Budget</label>
              <input
                type="text"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder={`e.g. 4000 ${currency}/day`}
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#16161c] border border-[var(--border)] dark:border-white/15 text-xs text-[var(--text)] dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block mb-1">Strict Allergies</label>
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="e.g. peanuts, dairy, shellfish"
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#16161c] border border-[var(--border)] dark:border-white/15 text-xs text-[var(--text)] dark:text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block mb-1">Disliked Foods</label>
              <input
                type="text"
                value={dislikes}
                onChange={(e) => setDislikes(e.target.value)}
                placeholder="e.g. liver, okra, mackerel"
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#16161c] border border-[var(--border)] dark:border-white/15 text-xs text-[var(--text)] dark:text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[40px] rounded-xl bg-[#E10600] hover:bg-red-600 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            Save &amp; Rebuild Plan
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void fetchPlan(true)}
            className="px-3 py-1 rounded-lg bg-rose-500/25 text-white font-bold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !activePlan ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)] dark:text-neutral-400 flex flex-col items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#E10600] animate-pulse" />
          <span>Crafting local meals for {country} within your targets...</span>
        </div>
      ) : activePlan && activePlan.meals.length > 0 ? (
        <div className="space-y-2.5">
          {activePlan.meals.map((meal) => {
            const isLogged = loggedIds.includes(meal.id);
            return (
              <div
                key={meal.id}
                className="p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#E10600]/20 text-[#FF6B6B] font-bold">
                        {meal.slot}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {meal.prepMinutes}m
                      </span>
                      {meal.estimatedCost && (
                        <span className="text-[10px] font-mono text-emerald-400 font-bold">
                          ~{meal.estimatedCost}
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[var(--text-muted)] dark:text-neutral-300">
                        {meal.calorieSource}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[var(--text)] dark:text-white mt-1.5">{meal.dishName}</h4>
                    <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-0.5">{meal.localNote}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleQuickLogMeal(meal)}
                    className={`min-h-[34px] px-3 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${
                      isLogged
                        ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                        : "bg-[#E10600] hover:bg-red-600 text-white"
                    }`}
                  >
                    {isLogged ? <Check className="w-3.5 h-3.5" /> : <Utensils className="w-3.5 h-3.5" />}
                    <span>{isLogged ? "Logged" : "Log Meal"}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-[var(--border)] dark:border-white/10">
                  <div className="text-[var(--text-muted)] dark:text-neutral-400 truncate max-w-[65%]">
                    {meal.ingredients.join(", ")}
                  </div>
                  <div className="font-mono font-bold text-white tabular-nums">
                    {meal.calories} kcal · P{meal.proteinG} C{meal.carbsG} F{meal.fatG}
                  </div>
                </div>
              </div>
            );
          })}
          <p className="text-[11px] text-neutral-500 text-center pt-1">{activePlan.safetyNote}</p>
        </div>
      ) : null}
    </div>
  );
}

