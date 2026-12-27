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

function detectsCoedMenAndWomen(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\bmen\s*(?:and|&|\/)\s*women\b/.test(lower) ||
    /\bwomen\s*(?:and|&|\/)\s*men\b/.test(lower) ||
    /\bfor\s+(?:both\s+)?(?:men|males)\s+(?:and|&)\s+(?:women|females)\b/.test(lower)
  );
}

function detectsFemaleExclusiveText(text: string): boolean {
  const lower = text.toLowerCase();
  if (!lower.trim() || detectsCoedMenAndWomen(lower)) return false;
  return (
    /\b(women|woman|women's|womens|female|ladies|hourglass|bikini|postpartum|pregnancy)\b/.test(lower) ||
    /women[_-]confidence/.test(lower) ||
    /womens[_-]confidence/.test(lower)
  );
}

function detectsMaleExclusiveText(text: string): boolean {
  const lower = text.toLowerCase();
  if (!lower.trim() || detectsCoedMenAndWomen(lower)) return false;
  return (
    /\b(men's|mens|for\s+men|men\s+immortal|men\s+hybrid|male)\b/.test(lower) ||
    /(?:^|[\s_-])men(?:[\s_-]|$)/.test(lower)
  );
}

/**
 * Resolves the effective audience of an exercise, workout, or program record from any explicit or textual field.
 * Even if an item omits `audience` or mistakenly stores `Everyone`, female-exclusive titles/descriptions resolve to `Female`.
 */
export function resolveItemAudience(record: {
  id?: unknown;
  programId?: unknown;
  title?: unknown;
  name?: unknown;
  shortDescription?: unknown;
  description?: unknown;
  audience?: unknown;
  genderSuitability?: unknown;
  womenCategories?: unknown;
  category?: unknown;
  searchTags?: unknown;
} | null | undefined): ContentAudience {
  if (!record) return "Everyone";

  if (Array.isArray(record.womenCategories) && record.womenCategories.length > 0) {
    return "Female";
  }

  const explicitAud =
    record.audience !== undefined && record.audience !== null && String(record.audience).trim() !== ""
      ? normalizeContentAudience(record.audience)
      : record.genderSuitability !== undefined &&
          record.genderSuitability !== null &&
          String(record.genderSuitability).trim() !== ""
        ? normalizeContentAudience(record.genderSuitability)
        : null;

  if (explicitAud === "Female") return "Female";
  if (explicitAud === "Male") return "Male";

  const tagsText = Array.isArray(record.searchTags) ? record.searchTags.join(" ") : "";
  const combinedTitleAndMeta = [
    record.id,
    record.programId,
    record.title,
    record.name,
    record.category,
    record.shortDescription,
    record.description,
    tagsText,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join(" ");

  if (detectsFemaleExclusiveText(combinedTitleAndMeta)) {
    return "Female";
  }

  if (detectsMaleExclusiveText(combinedTitleAndMeta)) {
    return "Male";
  }

  if (explicitAud) return explicitAud;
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
