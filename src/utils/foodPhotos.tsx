import React, { useState } from "react";
import { Utensils } from "lucide-react";

/**
 * Resolves a meal photograph URL only when a real photo URL is provided.
 * Returns empty string when unphotographed so cards render a clean blank placeholder.
 */
export function resolveFoodPhotoUrl(_foodName?: string | null, existingPhoto?: string | null): string {
  if (existingPhoto && existingPhoto.trim().length > 0) {
    return existingPhoto.trim();
  }
  return "";
}

export interface FoodPhotoThumbProps {
  name: string;
  photoUrl?: string | null;
  className?: string;
  /** Kept for compatibility; never substitutes a stock or challenge poster image. */
  allowStockFallback?: boolean;
}

/**
 * Crisp food photo thumbnail showing only real uploaded photos or a clean icon placeholder.
 */
export const FoodPhotoThumb: React.FC<FoodPhotoThumbProps> = ({
  name,
  photoUrl,
  className = "w-16 h-14 sm:w-20 sm:h-16 rounded-xl"
}) => {
  const [failed, setFailed] = useState(false);
  const resolved = resolveFoodPhotoUrl(name, photoUrl);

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
