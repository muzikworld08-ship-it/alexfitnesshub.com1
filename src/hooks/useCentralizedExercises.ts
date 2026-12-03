import { useMemo } from "react";
import { useApp } from "../context/AppContext";
import { Exercise } from "../data/exercises";
import { isCustomExerciseId, normalizeGifUrlForComparison } from "../utils/exerciseHydration";

let cachedRawList: Exercise[] | null = null;
let cachedDeduplicated: Exercise[] | null = null;

function getCachedDeduplicatedExercises(rawList: Exercise[]): Exercise[] {
  if (cachedRawList === rawList && cachedDeduplicated) {
    return cachedDeduplicated;
  }
  const seenIds = new Set<string>();
  const seenNameGif = new Set<string>();
  const deduplicated: Exercise[] = [];
  for (const ex of rawList) {
    if (!ex || !isCustomExerciseId(ex.id)) continue;
    const clean = (ex.name || "").toLowerCase().trim();
    if (!clean || seenIds.has(ex.id)) continue;
    const normGif = normalizeGifUrlForComparison(ex.customMediaUrl || ex.gifUrl || ex.imageUrl);
    const nameGifKey = `${clean}::${normGif}`;
    if (seenNameGif.has(nameGifKey)) continue;
    seenIds.add(ex.id);
    seenNameGif.add(nameGifKey);
    deduplicated.push(ex);
  }
  cachedRawList = rawList;
  cachedDeduplicated = deduplicated;
  return deduplicated;
}

export function useCentralizedExercises(): { exercises: Exercise[]; loading: boolean; error: Error | null } {
  let rawList: Exercise[] = [];
  try {
    const { exercises } = useApp();
    if (Array.isArray(exercises) && exercises.length > 0) {
      rawList = exercises;
    }
  } catch (err) {
    // Fallback if rendered outside AppContext
  }

  const exercises = useMemo(() => getCachedDeduplicatedExercises(rawList), [rawList]);

  return { exercises, loading: false, error: null };
}

export default useCentralizedExercises;
