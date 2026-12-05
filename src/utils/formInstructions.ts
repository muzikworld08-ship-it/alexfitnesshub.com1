export const FORM_INSTRUCTIONS_LABEL = "EXERCISE FORM & EQUIPMENT INSTRUCTIONS";
export const FORM_INSTRUCTIONS_PLACEHOLDER =
  "Enter instructions explaining the correct exercise form, equipment handling and movement technique...";
export const FORM_INSTRUCTIONS_MAX_LENGTH = 200;
export const PUBLIC_INSTRUCTIONS_HEADING = "HOW TO PERFORM THIS EXERCISE";

/**
 * Clamps live input/paste text strictly to the 200-character limit
 * without altering spaces or wording mid-typing.
 */
export function clampFormInstructionsInput(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.length > FORM_INSTRUCTIONS_MAX_LENGTH
    ? value.slice(0, FORM_INSTRUCTIONS_MAX_LENGTH)
    : value;
}

/**
 * Sanitizes persisted exercise form & equipment instructions while preserving
 * the administrator's exact wording verbatim (up to 200 characters).
 */
export function sanitizeFormInstructions(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.length > FORM_INSTRUCTIONS_MAX_LENGTH
    ? trimmed.slice(0, FORM_INSTRUCTIONS_MAX_LENGTH)
    : trimmed;
}

/**
 * Returns the live character counter string (e.g. "0/200").
 */
export function formatFormInstructionsCounter(value: unknown): string {
  const safe = clampFormInstructionsInput(value);
  return `${safe.length}/${FORM_INSTRUCTIONS_MAX_LENGTH}`;
}

/**
 * Resolves saved form & equipment instructions for a workout exercise item,
 * keyed strictly by exercise ID first (then exact catalog name only when the item
 * carries a generated display slot ID), returning "" when none have been saved.
 */
export function resolveExerciseFormInstructions(
  exerciseLike: {
    id?: string;
    exerciseId?: string;
    name?: string;
    exerciseName?: string;
    formInstructions?: string;
  } | null | undefined,
  libraryExercises?: Array<{
    id?: string;
    name?: string;
    formInstructions?: string;
  }>
): string {
  if (!exerciseLike) return "";

  const direct = sanitizeFormInstructions(exerciseLike.formInstructions);
  if (direct) return direct;

  if (!Array.isArray(libraryExercises) || libraryExercises.length === 0) {
    return "";
  }

  const candidateIds = [exerciseLike.exerciseId, exerciseLike.id]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);

  for (const cid of candidateIds) {
    const idMatch = libraryExercises.find((ex) => ex && ex.id === cid);
    if (idMatch) {
      return sanitizeFormInstructions(idMatch.formInstructions);
    }
  }

  const rawName = (exerciseLike.exerciseName || exerciseLike.name || "").trim().toLowerCase();
  if (!rawName) return "";

  const nameMatch = libraryExercises.find(
    (ex) => ex && typeof ex.name === "string" && ex.name.trim().toLowerCase() === rawName
  );
  return nameMatch ? sanitizeFormInstructions(nameMatch.formInstructions) : "";
}
