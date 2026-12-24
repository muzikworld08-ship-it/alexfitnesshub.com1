import React, { useState } from "react";
import { Utensils } from "lucide-react";

const FOOD_PHOTO_RULES: Array<{ keywords: string[]; url: string }> = [
  {
    keywords: ["watermelon"],
    url: "https://images.unsplash.com/photo-1563114773-84221bd62daa?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["banana", "plantain snack"],
    url: "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["mango"],
    url: "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["apple"],
    url: "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["pancake", "waffle", "crepe"],
    url: "https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["yogurt", "parfait", "berry", "berries", "strawberry", "blueberry", "chia"],
    url: "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["salmon"],
    url: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["tilapia", "catfish", "fish", "tuna", "sardine", "mackerel", "seafood", "shrimp", "prawn"],
    url: "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["egg", "omelette", "omelet", "frittata", "poached", "scrambled", "boiled egg"],
    url: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["jollof", "efo", "nigerian", "african", "moimoi", "moi-moi", "moi moi"],
    url: "https://images.unsplash.com/photo-1604329760661-e71dc83f8f26?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["fried rice", "biryani", "ofada", "coconut rice"],
    url: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["pepper soup", "soup", "stew", "bean", "beans", "egusi", "okra", "okro", "porridge", "curry"],
    url: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["smoothie", "shake", "whey", "protein drink", "juice"],
    url: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["oats", "oatmeal", "granola", "cereal", "muesli"],
    url: "https://images.unsplash.com/photo-1505252585461-04db1eb84625?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["avocado", "toast", "guacamole"],
    url: "https://images.unsplash.com/photo-1541519227354-08fa5d50c44d?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["wrap", "sandwich", "burrito", "shawarma", "burger", "bread", "toastie", "panini"],
    url: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["pasta", "spaghetti", "macaroni", "noodle", "indomie", "ramen"],
    url: "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["chicken", "turkey", "suya", "wings", "drumstick", "poultry"],
    url: "https://images.unsplash.com/photo-1532550907401-a500c9a57435?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["beef", "steak", "meat", "lamb", "pork", "ribs", "kebab", "asun"],
    url: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["groundnut", "peanut", "almond", "cashew", "walnut", "nut", "nuts", "seed"],
    url: "https://images.unsplash.com/photo-1599599810769-bcde5a160d32?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["rice", "brown rice", "white rice", "basmati", "couscous"],
    url: "https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["sweet potato", "plantain", "yam", "potato", "dodo", "fries"],
    url: "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["cucumber", "broccoli", "spinach", "lettuce", "cabbage", "veggie", "vegetable"],
    url: "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["salad", "caesar", "greens", "slaw"],
    url: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=240&q=80"
  },
  {
    keywords: ["quinoa", "bowl", "pea", "chickpea", "lentil"],
    url: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=240&q=80"
  }
];

const DEFAULT_FOOD_PHOTO =
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=240&q=80";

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
