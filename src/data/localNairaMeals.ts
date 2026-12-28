import type { MealSlot } from "../services/nutritionService";

export interface LocalNairaMeal {
  id: string;
  name: string;
  priceNaira: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  serving: string;
  defaultSlot: MealSlot;
}

export function formatNaira(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `₦${safe.toLocaleString("en-NG")}`;
}

export const LOCAL_NAIRA_MEALS: LocalNairaMeal[] = [
  {
    id: "ng_oats_groundnut_banana",
    name: "Oats, Groundnut & Banana",
    priceNaira: 900,
    calories: 390,
    proteinG: 14,
    carbsG: 56,
    fatG: 12,
    serving: "1 bowl",
    defaultSlot: "Breakfast",
  },
  {
    id: "ng_moi_moi_pap",
    name: "Moi Moi & Pap (Ogi)",
    priceNaira: 1200,
    calories: 410,
    proteinG: 18,
    carbsG: 58,
    fatG: 10,
    serving: "2 wraps + 1 cup",
    defaultSlot: "Breakfast",
  },
  {
    id: "ng_yam_egg_sauce",
    name: "Boiled Yam & Egg Sauce",
    priceNaira: 1500,
    calories: 520,
    proteinG: 22,
    carbsG: 64,
    fatG: 18,
    serving: "3 slices + 2 eggs",
    defaultSlot: "Breakfast",
  },
  {
    id: "ng_beans_plantain",
    name: "Beans & Ripe Plantain",
    priceNaira: 1400,
    calories: 510,
    proteinG: 21,
    carbsG: 72,
    fatG: 14,
    serving: "1 plate",
    defaultSlot: "Lunch",
  },
  {
    id: "ng_jollof_chicken",
    name: "Jollof Rice & Grilled Chicken",
    priceNaira: 2500,
    calories: 620,
    proteinG: 38,
    carbsG: 68,
    fatG: 18,
    serving: "1 plate + 1 thigh",
    defaultSlot: "Lunch",
  },
  {
    id: "ng_eba_egusi_fish",
    name: "Eba, Egusi & Smoked Fish",
    priceNaira: 2200,
    calories: 590,
    proteinG: 29,
    carbsG: 54,
    fatG: 26,
    serving: "1 wrap + soup",
    defaultSlot: "Dinner",
  },
  {
    id: "ng_beef_suya_cucumber",
    name: "Beef Suya & Cucumber",
    priceNaira: 2000,
    calories: 380,
    proteinG: 36,
    carbsG: 10,
    fatG: 21,
    serving: "1 portion",
    defaultSlot: "Snack",
  },
  {
    id: "ng_tilapia_sweet_potato",
    name: "Grilled Tilapia & Sweet Potato",
    priceNaira: 2800,
    calories: 540,
    proteinG: 42,
    carbsG: 46,
    fatG: 16,
    serving: "1 fish + 1 side",
    defaultSlot: "Dinner",
  },
];
