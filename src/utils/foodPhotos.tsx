import React, { useState } from "react";
import { Utensils } from "lucide-react";

import mealJollofChicken from "../assets/images/meal_jollof_chicken_1798674796908.jpg";
import mealMoiMoiPlantain from "../assets/images/meal_moi_moi_plantain_1798674797090.jpg";
import mealTilapiaPotato from "../assets/images/meal_tilapia_potato_1798674797245.jpg";
import mealOatsBanana from "../assets/images/meal_oats_banana_1798674797072.jpg";
import mealSuyaSalad from "../assets/images/meal_suya_salad_1798674798474.jpg";
import mealMangoSmoothie from "../assets/images/meal_mango_smoothie_1798674797531.jpg";

/**
 * Resolves a real meal photograph URL using uploaded/catalog photos first,
 * then matched local bundled culinary photography for healthy Nigerian & whole-food dishes.
 */
export function resolveFoodPhotoUrl(foodName?: string | null, existingPhoto?: string | null): string {
  if (existingPhoto && existingPhoto.trim().length > 0) {
    return existingPhoto.trim();
  }
  const q = String(foodName || "").trim().toLowerCase();
  if (!q) return mealJollofChicken;

  if (/(mango|smoothie|pawpaw|papaya|fruit|apple|berry|watermelon|tiger nut|tigernut|pumpkin seed|groundnut)/.test(q)) {
    return mealMangoSmoothie;
  }
  if (/(moi|akara|bean|plantain|boli|dodo|pap|ogi|yam|ewedu|amala|garri|eba|egusi|stew)/.test(q)) {
    return mealMoiMoiPlantain;
  }
  if (/(tilapia|catfish|mackerel|titus|salmon|fish|pepper soup|okra|potato|sweet potato|lentil)/.test(q)) {
    return mealTilapiaPotato;
  }
  if (/(oat|banana|yogurt|parfait|egg|toast|frittata|muffin|chia|breakfast|porridge|pancake)/.test(q)) {
    return mealOatsBanana;
  }
  if (/(suya|salad|avocado|wrap|black-eyed|pea|cucumber|garden egg|greens|spinach|turkey)/.test(q)) {
    return mealSuyaSalad;
  }
  if (/(jollof|ofada|rice|chicken|quinoa|grilled|bowl|lunch|dinner)/.test(q)) {
    return mealJollofChicken;
  }
  return mealJollofChicken;
}

export interface FoodPhotoThumbProps {
  name?: string;
  dishName?: string;
  photoUrl?: string | null;
  className?: string;
  /** Kept for compatibility; always preserves explicit uploaded URLs first. */
  allowStockFallback?: boolean;
}

/**
 * Crisp food photo thumbnail showing uploaded photos or matched bundled dish photography.
 */
export const FoodPhotoThumb: React.FC<FoodPhotoThumbProps> = ({
  name,
  dishName,
  photoUrl,
  className = "w-16 h-14 sm:w-20 sm:h-16 rounded-xl"
}) => {
  const [failed, setFailed] = useState(false);
  const resolved = resolveFoodPhotoUrl(name || dishName, photoUrl);

  if (failed || !resolved) {
    return (
      <div
        className={`${className} bg-[var(--surface-2)] dark:bg-[#1F1F25] border border-[var(--line)] flex items-center justify-center shrink-0`}
        aria-label={name}
      >
        <Utensils className="w-5 h-5 text-[var(--primary)]" />
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`${className} object-cover border border-[var(--line)] shrink-0 bg-[var(--surface-2)]`}
    />
  );
};

export default FoodPhotoThumb;
