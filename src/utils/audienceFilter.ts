export type ContentAudience = "Female" | "Male" | "Everyone";
export type UserGenderValue = "Female" | "Male" | "";

export const CONTENT_AUDIENCE_OPTIONS: ContentAudience[] = ["Everyone", "Female", "Male"];

/**
 * Normalizes legacy audience/genderSuitability strings into the canonical enum.
 * Missing or unrecognized values safely map to "Everyone".
 */
export function normalizeContentAudience(raw: unknown): ContentAudience {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "female" || s === "women" || s === "woman" || s === "f") return "Female";
  if (s === "male" || s === "men" || s === "man" || s === "m") return "Male";
  return "Everyone";
}

/**
 * Normalizes a user's saved profile gender.
 * Returns "" when no explicit Female/Male gender is saved.
 */
export function normalizeUserGender(raw: unknown): UserGenderValue {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "female" || s === "woman" || s === "women" || s === "f") return "Female";
  if (s === "male" || s === "man" || s === "men" || s === "m") return "Male";
  return "";
}

/**
 * Returns the Firestore `in` filter array for audience queries based on user gender.
 * - Female users query ["Female", "Everyone"]
 * - Male users query ["Male", "Everyone"]
 * - Users with no gender saved query ["Everyone"] until they choose one
 */
export function getAllowedAudiencesForGender(rawGender: unknown): ContentAudience[] {
  const g = normalizeUserGender(rawGender);
  if (g === "Female") return ["Female", "Everyone"];
  if (g === "Male") return ["Male", "Everyone"];
  return ["Everyone"];
}

/**
 * Strict audience visibility check used in lists, search, recommendations,
 * direct links, and AI filtering.
 */
export function isAudienceVisibleToUser(
  itemAudience: unknown,
  userGender: unknown,
  isAdmin: boolean = false
): boolean {
  if (isAdmin) return true;
  const aud = normalizeContentAudience(itemAudience);
  if (aud === "Everyone") return true;
  const g = normalizeUserGender(userGender);
  if (!g) return false;
  return aud === g;
}

/**
 * Resolves the effective audience of an exercise or program record from any legacy field.
 */
export function resolveItemAudience(record: {
  audience?: unknown;
  genderSuitability?: unknown;
  womenCategories?: unknown;
  category?: unknown;
} | null | undefined): ContentAudience {
  if (!record) return "Everyone";
  if (record.audience !== undefined && record.audience !== null && String(record.audience).trim() !== "") {
    return normalizeContentAudience(record.audience);
  }
  if (
    record.genderSuitability !== undefined &&
    record.genderSuitability !== null &&
    String(record.genderSuitability).trim() !== ""
  ) {
    return normalizeContentAudience(record.genderSuitability);
  }
  const cat = String(record.category ?? "").toLowerCase();
  if (cat.includes("women") || cat.includes("female")) return "Female";
  if (cat.includes("men's") || cat.includes("mens") || cat.includes("male")) return "Male";
  if (Array.isArray(record.womenCategories) && record.womenCategories.length > 0) return "Female";
  return "Everyone";
}

/**
 * Converts canonical ContentAudience back to legacy Exercise.genderSuitability field for compatibility.
 */
export function audienceToLegacySuitability(audience: ContentAudience): "Women" | "Men" | "Unisex" {
  if (audience === "Female") return "Women";
  if (audience === "Male") return "Men";
  return "Unisex";
}
