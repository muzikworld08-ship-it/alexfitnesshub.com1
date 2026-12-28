export type SubstanceUseHabit = "alcohol" | "smoke" | "both" | "neither";

export interface LifestyleHabits {
  regularFoods: string[];
  regularFoodsOther?: string;
  cravedFoods: string[];
  cravedFoodsOther?: string;
  substanceUse?: SubstanceUseHabit;
  boredomHabits: string[];
  boredomHabitsOther?: string;
  afterMealHabits: string[];
  afterMealHabitsOther?: string;
  updatedAt?: string;
}

export const EMPTY_LIFESTYLE_HABITS: LifestyleHabits = {
  regularFoods: [],
  regularFoodsOther: "",
  cravedFoods: [],
  cravedFoodsOther: "",
  substanceUse: undefined,
  boredomHabits: [],
  boredomHabitsOther: "",
  afterMealHabits: [],
  afterMealHabitsOther: "",
};

export const REGULAR_FOOD_OPTIONS: string[] = [
  "Rice & grains",
  "Bread & pasta",
  "Beans & lentils",
  "Chicken or turkey",
  "Fish & seafood",
  "Eggs & dairy",
  "Beef or red meat",
  "Vegetables & greens",
  "Fruits",
  "Yam, plantain or potatoes",
  "Fast food / fried meals",
  "Soups & stews",
  "Other",
];

export const CRAVED_FOOD_OPTIONS: string[] = [
  "Sweets & chocolate",
  "Sugary drinks / soda",
  "Pastries & baked goods",
  "Fried / fast food",
  "Salty snacks / chips",
  "Bread & noodles",
  "Ice cream / desserts",
  "Late-night snacks",
  "Spicy food",
  "Fruit or smoothies",
  "Rarely have cravings",
  "Other",
];

export const SUBSTANCE_USE_OPTIONS: Array<{
  id: SubstanceUseHabit;
  label: string;
  description: string;
}> = [
  { id: "neither", label: "Neither", description: "No alcohol or smoking" },
  { id: "alcohol", label: "Alcohol", description: "Occasional or regular drinks" },
  { id: "smoke", label: "Smoke", description: "Cigarettes, vape, or tobacco" },
  { id: "both", label: "Both", description: "Both alcohol and smoking" },
];

export const BOREDOM_HABIT_OPTIONS: string[] = [
  "Snack or eat",
  "Scroll on my phone",
  "Watch TV / videos",
  "Sleep or lie down",
  "Go for a walk",
  "Play games",
  "Work out or stretch",
  "Chat with friends",
  "Work or study",
  "Other",
];

export const AFTER_MEAL_HABIT_OPTIONS: string[] = [
  "Sit at a desk or couch",
  "Lie down or nap",
  "Take a short walk",
  "Drink tea or coffee",
  "Eat dessert / sweets",
  "Wash dishes / chores",
  "Scroll on my phone",
  "Go straight to work/activities",
  "Other",
];

function cleanStringList(input: unknown, maxItems = 15): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    const val = String(item || "").trim().slice(0, 80);
    if (!val || seen.has(val.toLowerCase())) continue;
    seen.add(val.toLowerCase());
    out.push(val);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeLifestyleHabits(raw?: Partial<LifestyleHabits> | null): LifestyleHabits {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_LIFESTYLE_HABITS };
  }
  const substanceUse: SubstanceUseHabit | undefined =
    raw.substanceUse === "alcohol" ||
    raw.substanceUse === "smoke" ||
    raw.substanceUse === "both" ||
    raw.substanceUse === "neither"
      ? raw.substanceUse
      : undefined;

  const out: LifestyleHabits = {
    regularFoods: cleanStringList(raw.regularFoods),
    cravedFoods: cleanStringList(raw.cravedFoods),
    boredomHabits: cleanStringList(raw.boredomHabits),
    afterMealHabits: cleanStringList(raw.afterMealHabits),
    ...(substanceUse ? { substanceUse } : {}),
    ...(typeof raw.regularFoodsOther === "string" && raw.regularFoodsOther.trim()
      ? { regularFoodsOther: raw.regularFoodsOther.trim().slice(0, 140) }
      : {}),
    ...(typeof raw.cravedFoodsOther === "string" && raw.cravedFoodsOther.trim()
      ? { cravedFoodsOther: raw.cravedFoodsOther.trim().slice(0, 140) }
      : {}),
    ...(typeof raw.boredomHabitsOther === "string" && raw.boredomHabitsOther.trim()
      ? { boredomHabitsOther: raw.boredomHabitsOther.trim().slice(0, 140) }
      : {}),
    ...(typeof raw.afterMealHabitsOther === "string" && raw.afterMealHabitsOther.trim()
      ? { afterMealHabitsOther: raw.afterMealHabitsOther.trim().slice(0, 140) }
      : {}),
    ...(typeof raw.updatedAt === "string" && raw.updatedAt.trim()
      ? { updatedAt: raw.updatedAt.trim() }
      : {}),
  };
  return out;
}

export function hasAnyLifestyleHabitsData(raw?: Partial<LifestyleHabits> | null): boolean {
  if (!raw) return false;
  return Boolean(
    (Array.isArray(raw.regularFoods) && raw.regularFoods.length > 0) ||
      (Array.isArray(raw.cravedFoods) && raw.cravedFoods.length > 0) ||
      Boolean(raw.substanceUse) ||
      (Array.isArray(raw.boredomHabits) && raw.boredomHabits.length > 0) ||
      (Array.isArray(raw.afterMealHabits) && raw.afterMealHabits.length > 0)
  );
}

export function isLifestyleHabitsComplete(raw?: Partial<LifestyleHabits> | null): boolean {
  if (!raw) return false;
  const hasRegular =
    (Array.isArray(raw.regularFoods) &&
      raw.regularFoods.some((v) => v !== "Other")) ||
    Boolean(raw.regularFoodsOther?.trim());
  const hasCravings =
    (Array.isArray(raw.cravedFoods) &&
      raw.cravedFoods.some((v) => v !== "Other")) ||
    Boolean(raw.cravedFoodsOther?.trim());
  const hasSubstance =
    raw.substanceUse === "alcohol" ||
    raw.substanceUse === "smoke" ||
    raw.substanceUse === "both" ||
    raw.substanceUse === "neither";
  const hasBoredom =
    (Array.isArray(raw.boredomHabits) &&
      raw.boredomHabits.some((v) => v !== "Other")) ||
    Boolean(raw.boredomHabitsOther?.trim());
  const hasAfterMeal =
    (Array.isArray(raw.afterMealHabits) &&
      raw.afterMealHabits.some((v) => v !== "Other")) ||
    Boolean(raw.afterMealHabitsOther?.trim());

  return hasRegular && hasCravings && hasSubstance && hasBoredom && hasAfterMeal;
}

function formatWithOther(items: string[], other?: string): string {
  const cleaned = items.filter((i) => i !== "Other");
  if (other && other.trim()) cleaned.push(other.trim());
  return cleaned.join(", ");
}

export function formatLifestyleHabitsSummary(raw?: Partial<LifestyleHabits> | null): string {
  if (!hasAnyLifestyleHabitsData(raw)) return "";
  const h = normalizeLifestyleHabits(raw);
  const parts: string[] = [];

  const regular = formatWithOther(h.regularFoods, h.regularFoodsOther);
  if (regular) parts.push(`RegularFoods: ${regular}`);

  const craved = formatWithOther(h.cravedFoods, h.cravedFoodsOther);
  if (craved) parts.push(`Cravings: ${craved}`);

  if (h.substanceUse) {
    parts.push(`Alcohol/Smoke: ${h.substanceUse}`);
  }

  const boredom = formatWithOther(h.boredomHabits, h.boredomHabitsOther);
  if (boredom) parts.push(`WhenBored: ${boredom}`);

  const afterMeal = formatWithOther(h.afterMealHabits, h.afterMealHabitsOther);
  if (afterMeal) parts.push(`AfterEating: ${afterMeal}`);

  return parts.join(" | ");
}

export interface LifestyleInsight {
  category: "Eating Habits" | "Food Choices" | "Daily Activity" | "Habit Upgrade";
  title: string;
  tip: string;
}

/**
 * Generates supportive, practical, non-judgmental recommendations locally
 * so the Nutrition Hub & AI Coach can show immediate personalized value.
 */
export function buildLocalLifestyleInsights(
  raw?: Partial<LifestyleHabits> | null,
  goalLabel?: string | null
): LifestyleInsight[] {
  if (!hasAnyLifestyleHabitsData(raw)) return [];
  const h = normalizeLifestyleHabits(raw);
  const insights: LifestyleInsight[] = [];
  const goalText = (goalLabel || "").toLowerCase();
  const isFatLoss = goalText.includes("lose") || goalText.includes("fat");

  const regularLower = `${h.regularFoods.join(" ")} ${h.regularFoodsOther || ""}`.toLowerCase();
  const cravedLower = `${h.cravedFoods.join(" ")} ${h.cravedFoodsOther || ""}`.toLowerCase();
  const boredomLower = `${h.boredomHabits.join(" ")} ${h.boredomHabitsOther || ""}`.toLowerCase();
  const afterMealLower = `${h.afterMealHabits.join(" ")} ${h.afterMealHabitsOther || ""}`.toLowerCase();

  if (cravedLower.includes("sweet") || cravedLower.includes("sugary") || cravedLower.includes("pastries") || cravedLower.includes("dessert") || cravedLower.includes("ice cream")) {
    insights.push({
      category: "Food Choices",
      title: "Balance cravings without strict banning",
      tip: isFatLoss
        ? "Pair sweet cravings with protein or fruit (like Greek yogurt + berries or dark chocolate after a balanced meal) to keep energy steady and stay close to your calorie goal."
        : "Eating enough protein and fiber earlier in the day naturally calms afternoon sugar cravings. Keep a favorite portioned treat guilt-free after dinner.",
    });
  } else if (cravedLower.includes("fried") || cravedLower.includes("fast food") || cravedLower.includes("salty")) {
    insights.push({
      category: "Food Choices",
      title: "Upgrade crunchy & savory cravings",
      tip: "Swap deep-fried sides a few times a week for air-fried or roasted potatoes, seasoned popcorn, or grilled protein wraps so you still get the crunch you enjoy.",
    });
  } else if (regularLower.includes("fast food") || regularLower.includes("fried")) {
    insights.push({
      category: "Eating Habits",
      title: "Simple one-meal swap",
      tip: "Start by upgrading just one regular fried or takeout meal per day to a grilled or home-cooked option with an extra serving of vegetables.",
    });
  }

  if (afterMealLower.includes("lie down") || afterMealLower.includes("nap") || afterMealLower.includes("sit")) {
    insights.push({
      category: "Daily Activity",
      title: "Try a 10-minute post-meal walk",
      tip: "A relaxed 10-minute stroll after your biggest meal supports smoother digestion, steadier energy, and extra daily steps — no intense workout needed.",
    });
  } else if (afterMealLower.includes("walk")) {
    insights.push({
      category: "Daily Activity",
      title: "Keep your post-meal walk streak",
      tip: "Walking after eating is already one of the best habits for digestion and recovery. Keep that momentum going on busy days.",
    });
  }

  if (boredomLower.includes("snack") || boredomLower.includes("eat")) {
    insights.push({
      category: "Eating Habits",
      title: "Pause for a quick hunger check",
      tip: "When boredom triggers snacking, drink a tall glass of water and wait 5 minutes or take a quick stretch. If you're still hungry, grab a protein-rich snack.",
    });
  } else if (boredomLower.includes("scroll") || boredomLower.includes("watch") || boredomLower.includes("sleep")) {
    insights.push({
      category: "Daily Activity",
      title: "Add 5-minute movement breaks",
      tip: "Next time you reach for your phone or screen out of boredom, try 5 minutes of light walking or shoulder/hip stretches first — it boosts focus and mood fast.",
    });
  }

  if (h.substanceUse === "alcohol" || h.substanceUse === "both") {
    insights.push({
      category: "Habit Upgrade",
      title: "Protect recovery on social nights",
      tip: "Hydrate with a full glass of water between drinks and aim for a protein-focused meal beforehand so sleep quality and next-day training recovery stay strong.",
    });
  }
  if (h.substanceUse === "smoke" || h.substanceUse === "both") {
    insights.push({
      category: "Habit Upgrade",
      title: "Support lung & stamina recovery",
      tip: "Small steps count. Deep breathing breaks, steady hydration, and gentle cardio can make breathing feel easier over time — and if you ever want to cut back, support tools can help.",
    });
  }

  if (insights.length === 0) {
    insights.push({
      category: "Eating Habits",
      title: "Build on your steady foundation",
      tip: "Consistent meals, plenty of water, and light daily movement between workouts compound into big results over time.",
    });
  }

  return insights.slice(0, 4);
}
