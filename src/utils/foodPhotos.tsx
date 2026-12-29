import React, { useState } from "react";
import { Utensils } from "lucide-react";

const FOOD_PHOTO_RULES: Array<{ keywords: string[]; url: string }> = [
  {
    keywords: ["jollof", "rice", "plantain", "yam", "beans", "chicken", "suya", "beef", "fish", "tilapia", "egg", "oats", "salad", "bowl"],
    url: "/images/nutrition-meal-calibrator.webp"
  },
  {
    keywords: ["smoothie", "shake", "yogurt", "parfait", "fruit", "banana", "mango", "watermelon", "apple"],
    url: "/images/nutrition-meal-calibrator.webp"
  }
];

const DEFAULT_FOOD_PHOTO = "/images/nutrition-meal-calibrator.webp";

/**
 * Resolves a matching food photograph URL for any meal name, ingredient, or recipe title.
 * Always prioritizes a user-captured photoDataUrl when available.
 */
export function resolveFoodPhotoUrl(foodName?: string | null, existingPhoto?: string | null): string {
  if (existingPhoto && existingPhoto.trim().length > 0) {
    return existingPhoto.trim();
  }
  const normalized = String(foodName || "").toLowerCase();
  if (!normalized) return DEFAULT_FOOD_PHOTO;

  for (const rule of FOOD_PHOTO_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return rule.url;
    }
  }
  return DEFAULT_FOOD_PHOTO;
}

export interface FoodPhotoThumbProps {
  name: string;
  photoUrl?: string | null;
  className?: string;
  /** When false (used in Diary), never substitutes a stock photo when photoUrl is empty. */
  allowStockFallback?: boolean;
}

/**
 * Crisp food photo thumbnail with automatic fallback to a clean styled icon if offline or unphotographed.
 */
export const FoodPhotoThumb: React.FC<FoodPhotoThumbProps> = ({
  name,
  photoUrl,
  className = "w-16 h-14 sm:w-20 sm:h-16 rounded-xl",
  allowStockFallback = true
}) => {
  const [failed, setFailed] = useState(false);
  const cleanUserPhoto = photoUrl && photoUrl.trim().length > 0 ? photoUrl.trim() : "";
  const resolved = allowStockFallback ? resolveFoodPhotoUrl(name, cleanUserPhoto) : cleanUserPhoto;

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
