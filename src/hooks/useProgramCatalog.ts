import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firebase";
import {
  CORE_PROGRAM_CATALOG_UI,
  normalizeProgramCatalogKey,
  type ProgramCatalogEntry,
} from "../constants/programCatalog";

export interface UseProgramCatalogResult {
  programs: ProgramCatalogEntry[];
  allProgramsIncludingHidden: ProgramCatalogEntry[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Real-time catalog hook merging Firestore `programs` + `challenges` documents
 * with the canonical 5 flagship programs (`CORE_PROGRAM_CATALOG_UI`).
 * Preserves Admin-uploaded images, titles, durations, difficulty, publish flags,
 * sort order, and custom Admin-created challenges.
 */
export function useProgramCatalog(includeUnpublished: boolean = false): UseProgramCatalogResult {
  const [programsDocs, setProgramsDocs] = useState<Record<string, any>>({});
  const [challengesDocs, setChallengesDocs] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState<boolean>(Boolean(db));
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const retry = useCallback(() => {
    setError(null);
    setLoading(Boolean(db));
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    let programsSettled = false;
    let challengesSettled = false;

    const markSettled = () => {
      if (programsSettled && challengesSettled) {
        setLoading(false);
      }
    };

    const unsubPrograms = onSnapshot(
      collection(db, "programs"),
      (snap) => {
        const next: Record<string, any> = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        setProgramsDocs(next);
        setError(null);
        programsSettled = true;
        markSettled();
      },
      (err) => {
        programsSettled = true;
        setError(err?.message || "Failed to load programs catalog from Cloud Firestore.");
        markSettled();
      }
    );

    const unsubChallenges = onSnapshot(
      collection(db, "challenges"),
      (snap) => {
        const next: Record<string, any> = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        setChallengesDocs(next);
        challengesSettled = true;
        markSettled();
      },
      (err) => {
        challengesSettled = true;
        // Challenges collection is secondary; surface warning only if primary failed
        console.warn("[useProgramCatalog] challenges subscription warning:", err?.message || err);
        markSettled();
      }
    );

    return () => {
      unsubPrograms();
      unsubChallenges();
    };
  }, [reloadNonce]);

  const allProgramsIncludingHidden = useMemo(() => {
    const mergedMap = new Map<string, ProgramCatalogEntry>();

    // Seed with canonical 5 flagship programs
    for (const core of CORE_PROGRAM_CATALOG_UI) {
      mergedMap.set(core.id, { ...core });
    }

    // Merge Firestore `challenges` docs first (admin edits/custom challenges)
    for (const [docId, data] of Object.entries(challengesDocs)) {
      const normalizedKey = normalizeProgramCatalogKey(docId);
      const existing = mergedMap.get(normalizedKey);
      if (existing) {
        mergedMap.set(normalizedKey, {
          ...existing,
          title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : existing.title,
          shortDescription:
            typeof data.shortDescription === "string" && data.shortDescription.trim()
              ? data.shortDescription.trim()
              : typeof data.description === "string" && data.description.trim()
              ? data.description.trim()
              : existing.shortDescription,
          description:
            typeof data.description === "string" && data.description.trim()
              ? data.description.trim()
              : existing.description,
          duration:
            typeof data.duration === "string" && data.duration.trim()
              ? data.duration.trim()
              : typeof data.durationDays === "number" && data.durationDays > 0
              ? `${data.durationDays} Days`
              : existing.duration,
          totalDays: Number(data.totalDays || data.durationDays) || existing.totalDays,
          difficulty:
            typeof data.difficulty === "string" && data.difficulty.trim()
              ? data.difficulty.trim()
              : existing.difficulty,
          category:
            typeof data.category === "string" && data.category.trim()
              ? data.category.trim()
              : existing.category,
          isPremium: typeof data.isPremium === "boolean" ? data.isPremium : existing.isPremium,
          published: typeof data.published === "boolean" ? data.published : existing.published,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : existing.sortOrder,
          thumbnailUrl:
            typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : existing.thumbnailUrl,
          heroImageUrl:
            typeof data.heroImageUrl === "string" && data.heroImageUrl.trim()
              ? data.heroImageUrl.trim()
              : existing.heroImageUrl,
          customWorkouts: Array.isArray(data.workouts) ? data.workouts : existing.customWorkouts,
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : existing.updatedAt,
        });
      } else if (data?.title) {
        const totalDays = Number(data.totalDays || data.durationDays) || 30;
        mergedMap.set(docId, {
          id: docId,
          programId: docId,
          progressKey: docId,
          title: String(data.title),
          shortDescription: String(data.shortDescription || data.description || "Structured training challenge."),
          description: String(data.description || data.shortDescription || "Structured training challenge."),
          duration: String(data.duration || `${totalDays} Days`),
          totalDays,
          difficulty: String(data.difficulty || "All Levels"),
          category: String(data.category || "Custom Challenge"),
          isPremium: Boolean(data.isPremium),
          published: typeof data.published === "boolean" ? data.published : true,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 100,
          thumbnailUrl:
            typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : "",
          heroImageUrl:
            typeof data.heroImageUrl === "string" && data.heroImageUrl.trim()
              ? data.heroImageUrl.trim()
              : typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : "",
          routeView: `custom-program:${docId}`,
          isCoreFlagship: false,
          catalogGroup: data.catalogGroup === "academy" ? "academy" : "challenge",
          customWorkouts: Array.isArray(data.workouts) ? data.workouts : [],
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : undefined,
        });
      }
    }

    // Merge authoritative Firestore `programs` docs (highest precedence)
    for (const [docId, data] of Object.entries(programsDocs)) {
      const normalizedKey = normalizeProgramCatalogKey(docId);
      const existing = mergedMap.get(normalizedKey);
      const targetKey = existing ? existing.id : docId;

      if (existing) {
        mergedMap.set(targetKey, {
          ...existing,
          title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : existing.title,
          shortDescription:
            typeof data.shortDescription === "string" && data.shortDescription.trim()
              ? data.shortDescription.trim()
              : typeof data.description === "string" && data.description.trim()
              ? data.description.trim()
              : existing.shortDescription,
          description:
            typeof data.description === "string" && data.description.trim()
              ? data.description.trim()
              : existing.description,
          duration:
            typeof data.duration === "string" && data.duration.trim()
              ? data.duration.trim()
              : typeof data.totalDays === "number" && data.totalDays > 0
              ? `${data.totalDays} Days`
              : existing.duration,
          totalDays: Number(data.totalDays || data.durationDays) || existing.totalDays,
          difficulty:
            typeof data.difficulty === "string" && data.difficulty.trim()
              ? data.difficulty.trim()
              : existing.difficulty,
          category:
            typeof data.category === "string" && data.category.trim()
              ? data.category.trim()
              : existing.category,
          isPremium: typeof data.isPremium === "boolean" ? data.isPremium : existing.isPremium,
          published: typeof data.published === "boolean" ? data.published : existing.published,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : existing.sortOrder,
          thumbnailUrl:
            typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : existing.thumbnailUrl,
          heroImageUrl:
            typeof data.heroImageUrl === "string" && data.heroImageUrl.trim()
              ? data.heroImageUrl.trim()
              : existing.heroImageUrl,
          customWorkouts: Array.isArray(data.customWorkouts) ? data.customWorkouts : existing.customWorkouts,
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : existing.updatedAt,
        });
      } else if (data?.title) {
        const totalDays = Number(data.totalDays || data.durationDays) || 30;
        mergedMap.set(docId, {
          id: docId,
          programId: docId,
          progressKey: docId,
          title: String(data.title),
          shortDescription: String(data.shortDescription || data.description || "Structured training program."),
          description: String(data.description || data.shortDescription || "Structured training program."),
          duration: String(data.duration || `${totalDays} Days`),
          totalDays,
          difficulty: String(data.difficulty || "All Levels"),
          category: String(data.category || "Program"),
          isPremium: Boolean(data.isPremium),
          published: typeof data.published === "boolean" ? data.published : true,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 100,
          thumbnailUrl:
            typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : "",
          heroImageUrl:
            typeof data.heroImageUrl === "string" && data.heroImageUrl.trim()
              ? data.heroImageUrl.trim()
              : typeof data.thumbnailUrl === "string" && data.thumbnailUrl.trim()
              ? data.thumbnailUrl.trim()
              : "",
          routeView: typeof data.routeView === "string" && data.routeView.trim() ? data.routeView.trim() : `custom-program:${docId}`,
          isCoreFlagship: false,
          catalogGroup: data.catalogGroup === "academy" ? "academy" : "challenge",
          customWorkouts: Array.isArray(data.customWorkouts) ? data.customWorkouts : [],
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : undefined,
        });
      }
    }

    return Array.from(mergedMap.values()).sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }, [programsDocs, challengesDocs]);

  const programs = useMemo(
    () =>
      includeUnpublished
        ? allProgramsIncludingHidden
        : allProgramsIncludingHidden.filter((p) => p.published !== false),
    [allProgramsIncludingHidden, includeUnpublished]
  );

  return {
    programs,
    allProgramsIncludingHidden,
    loading,
    error,
    retry,
  };
}
