import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, limit, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import {
  CORE_PROGRAM_CATALOG_UI,
  getProgramFallbackArtwork,
  isEphemeralServerAssetUrl,
  normalizeProgramCatalogKey,
  type ProgramCatalogEntry,
  type ProgramEnvironment,
} from "../constants/programCatalog";
import { normalizeAiChallengeConfig, normalizeChallengeMode } from "../types/aiChallenge";
import { useApp, isEmailAdmin } from "../context/AppContext";
import {
  getAllowedAudiencesForGender,
  isAudienceVisibleToUser,
  normalizeContentAudience,
  resolveItemAudience,
} from "../utils/audienceFilter";

function parseEnvironment(raw: unknown): ProgramEnvironment | undefined {
  if (raw === "home" || raw === "gym" || raw === "both") return raw;
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if (clean === "home" || clean === "home workout") return "home";
    if (clean === "gym" || clean === "gym workout") return "gym";
    if (clean === "both" || clean === "home & gym") return "both";
  }
  return undefined;
}

const CATALOG_CACHE_TTL_MS = 3 * 60 * 1000;
let cachedProgramsDocs: Record<string, any> | null = null;
let cachedChallengesDocs: Record<string, any> | null = null;
let catalogCacheFetchedAt = 0;
let catalogCacheScopeKey = "";
const catalogCacheInvalidationListeners = new Set<() => void>();

/**
 * Clears the in-memory program catalog cache and triggers every mounted
 * `useProgramCatalog` hook (public Training Hub, Workouts tab, Home, etc.)
 * to fetch fresh cover images, published flags, and program metadata immediately.
 */
export function invalidateProgramCatalogCache(): void {
  cachedProgramsDocs = null;
  cachedChallengesDocs = null;
  catalogCacheFetchedAt = 0;
  catalogCacheScopeKey = "";
  catalogCacheInvalidationListeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

function pickPreferredMediaUrl(
  candidate: unknown,
  fallback: string,
  allowEphemeralRaw: boolean
): string {
  const clean = typeof candidate === "string" ? candidate.trim() : "";
  if (!clean) return fallback;
  if (!allowEphemeralRaw && isEphemeralServerAssetUrl(clean)) {
    return fallback;
  }
  return clean;
}

export interface UseProgramCatalogResult {
  programs: ProgramCatalogEntry[];
  allProgramsIncludingHidden: ProgramCatalogEntry[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Real-time / TTL-cached catalog hook merging Firestore `programs` + `challenges`
 * documents with the canonical 5 flagship programs (`CORE_PROGRAM_CATALOG_UI`).
 * Uses bounded 3-min cached getDocs on public/member views and real-time listeners for Admin.
 */
export function useProgramCatalog(includeUnpublished: boolean = false): UseProgramCatalogResult {
  const { user } = useApp();
  const isAdminUser = Boolean(
    user && (user.role === "admin" || (user.email && isEmailAdmin(user.email)))
  );
  const userGender =
    user?.gender ||
    (user?.workoutTrack === "female" || user?.trainingPreferences?.workoutTrack === "female"
      ? "Female"
      : user?.workoutTrack === "male" || user?.trainingPreferences?.workoutTrack === "male"
        ? "Male"
        : "");
  const [programsDocs, setProgramsDocs] = useState<Record<string, any>>(() => cachedProgramsDocs || {});
  const [challengesDocs, setChallengesDocs] = useState<Record<string, any>>(() => cachedChallengesDocs || {});
  const [loading, setLoading] = useState<boolean>(Boolean(db) && (includeUnpublished || !cachedProgramsDocs));
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const retry = useCallback(() => {
    cachedProgramsDocs = null;
    cachedChallengesDocs = null;
    catalogCacheFetchedAt = 0;
    catalogCacheScopeKey = "";
    setError(null);
    setLoading(Boolean(db));
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const onInvalidate = () => {
      setReloadNonce((n) => n + 1);
    };
    catalogCacheInvalidationListeners.add(onInvalidate);
    return () => {
      catalogCacheInvalidationListeners.delete(onInvalidate);
    };
  }, []);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    const scopeKey = `${isAdminUser ? "admin" : "user"}:${userGender || "none"}`;

    if (!includeUnpublished) {
      if (
        cachedProgramsDocs &&
        cachedChallengesDocs &&
        catalogCacheScopeKey === scopeKey &&
        Date.now() - catalogCacheFetchedAt < CATALOG_CACHE_TTL_MS
      ) {
        setProgramsDocs(cachedProgramsDocs);
        setChallengesDocs(cachedChallengesDocs);
        setLoading(false);
        return;
      }

      let cancelled = false;
      const allowedAudiences = getAllowedAudiencesForGender(userGender);
      const programsQuery = isAdminUser
        ? query(collection(db, "programs"), limit(60))
        : query(collection(db, "programs"), where("audience", "in", allowedAudiences), limit(60));
      const challengesQuery = isAdminUser
        ? query(collection(db, "challenges"), limit(60))
        : query(collection(db, "challenges"), where("audience", "in", allowedAudiences), limit(60));

      Promise.all([
        getDocs(programsQuery),
        getDocs(challengesQuery).catch(() => null),
      ])
        .then(([progSnap, chalSnap]) => {
          if (cancelled) return;
          const nextPrograms: Record<string, any> = {};
          progSnap.forEach((docSnap) => {
            nextPrograms[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
          });
          const nextChallenges: Record<string, any> = {};
          if (chalSnap) {
            chalSnap.forEach((docSnap) => {
              nextChallenges[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
            });
          }
          cachedProgramsDocs = nextPrograms;
          cachedChallengesDocs = nextChallenges;
          catalogCacheFetchedAt = Date.now();
          catalogCacheScopeKey = scopeKey;
          setProgramsDocs(nextPrograms);
          setChallengesDocs(nextChallenges);
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err?.message || "Failed to load programs catalog from Cloud Firestore.");
          setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    let programsSettled = false;
    let challengesSettled = false;

    const markSettled = () => {
      if (programsSettled && challengesSettled) {
        setLoading(false);
      }
    };

    const unsubPrograms = onSnapshot(
      query(collection(db, "programs"), limit(80)),
      (snap) => {
        const next: Record<string, any> = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        cachedProgramsDocs = next;
        catalogCacheFetchedAt = Date.now();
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
      query(collection(db, "challenges"), limit(80)),
      (snap) => {
        const next: Record<string, any> = {};
        snap.forEach((docSnap) => {
          next[docSnap.id] = { id: docSnap.id, ...docSnap.data() };
        });
        cachedChallengesDocs = next;
        setChallengesDocs(next);
        challengesSettled = true;
        markSettled();
      },
      (err) => {
        challengesSettled = true;
        console.warn("[useProgramCatalog] challenges subscription warning:", err?.message || err);
        markSettled();
      }
    );

    return () => {
      unsubPrograms();
      unsubChallenges();
    };
  }, [reloadNonce, includeUnpublished, isAdminUser, userGender]);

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
        const resolvedAudience = resolveItemAudience({
          id: existing.id,
          programId: existing.programId,
          title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : existing.title,
          shortDescription: data.shortDescription || existing.shortDescription,
          description: data.description || existing.description,
          category: data.category || existing.category,
          audience: data.audience || existing.audience,
        });
        const fallbackThumb = getProgramFallbackArtwork(existing, "thumbnail");
        const fallbackHero = getProgramFallbackArtwork(existing, "hero");
        const nextThumb = pickPreferredMediaUrl(data.thumbnailUrl, existing.thumbnailUrl || fallbackThumb, includeUnpublished);
        const nextHero = pickPreferredMediaUrl(data.heroImageUrl, existing.heroImageUrl || fallbackHero, includeUnpublished);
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
          environment:
            existing.id === "free_foundation_workout"
              ? "both"
              : parseEnvironment(data.environment) || existing.environment,
          audience: resolvedAudience,
          audienceNeedsReview:
            typeof data.audienceNeedsReview === "boolean"
              ? data.audienceNeedsReview
              : !data.audience
              ? true
              : existing.audienceNeedsReview,
          isPremium: typeof data.isPremium === "boolean" ? data.isPremium : existing.isPremium,
          published: typeof data.published === "boolean" ? data.published : existing.published,
          aiRulesEnabled: typeof data.aiRulesEnabled === "boolean" ? data.aiRulesEnabled : Boolean(existing.aiRulesEnabled),
          challengeMode:
            data.challengeMode === "ai_personalized" || data.challengeMode === "manual"
              ? normalizeChallengeMode(data.challengeMode)
              : existing.challengeMode,
          aiConfig:
            data.aiConfig && typeof data.aiConfig === "object"
              ? normalizeAiChallengeConfig(data.aiConfig)
              : existing.aiConfig,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : existing.sortOrder,
          thumbnailUrl: nextThumb,
          heroImageUrl: nextHero,
          customWorkouts: Array.isArray(data.workouts) ? data.workouts : existing.customWorkouts,
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : existing.updatedAt,
        });
      } else if (data?.title) {
        const totalDays = Number(data.totalDays || data.durationDays) || 30;
        const resolvedEnv =
          docId === "free_foundation_workout"
            ? "both"
            : parseEnvironment(data.environment) || parseEnvironment(data.category);
        const resolvedAudience = resolveItemAudience({
          id: docId,
          programId: docId,
          title: data.title,
          shortDescription: data.shortDescription,
          description: data.description,
          category: data.category,
          audience: data.audience,
        });
        const fallbackThumb = getProgramFallbackArtwork(
          { id: docId, programId: docId, title: String(data.title), category: String(data.category || ""), environment: resolvedEnv, audience: resolvedAudience },
          "thumbnail"
        );
        const fallbackHero = getProgramFallbackArtwork(
          { id: docId, programId: docId, title: String(data.title), category: String(data.category || ""), environment: resolvedEnv, audience: resolvedAudience },
          "hero"
        );
        const nextThumb = pickPreferredMediaUrl(data.thumbnailUrl, includeUnpublished ? "" : fallbackThumb, includeUnpublished);
        const nextHero = pickPreferredMediaUrl(data.heroImageUrl || data.thumbnailUrl, includeUnpublished ? "" : fallbackHero, includeUnpublished);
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
          environment: resolvedEnv,
          audience: resolvedAudience,
          audienceNeedsReview:
            typeof data.audienceNeedsReview === "boolean" ? data.audienceNeedsReview : !data.audience,
          isPremium: Boolean(data.isPremium),
          published: typeof data.published === "boolean" ? data.published : true,
          aiRulesEnabled: Boolean(data.aiRulesEnabled),
          challengeMode: normalizeChallengeMode(data.challengeMode),
          aiConfig:
            data.aiConfig && typeof data.aiConfig === "object"
              ? normalizeAiChallengeConfig(data.aiConfig)
              : undefined,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 100,
          thumbnailUrl: nextThumb,
          heroImageUrl: nextHero,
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
        const resolvedAudience = resolveItemAudience({
          id: existing.id,
          programId: existing.programId,
          title: typeof data.title === "string" && data.title.trim() ? data.title.trim() : existing.title,
          shortDescription: data.shortDescription || existing.shortDescription,
          description: data.description || existing.description,
          category: data.category || existing.category,
          audience: data.audience || existing.audience,
        });
        const fallbackThumb = getProgramFallbackArtwork(existing, "thumbnail");
        const fallbackHero = getProgramFallbackArtwork(existing, "hero");
        const nextThumb = pickPreferredMediaUrl(
          data.thumbnailUrl,
          existing.thumbnailUrl || fallbackThumb,
          includeUnpublished
        );
        const nextHero = pickPreferredMediaUrl(
          data.heroImageUrl,
          existing.heroImageUrl || fallbackHero,
          includeUnpublished
        );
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
          environment:
            targetKey === "free_foundation_workout"
              ? "both"
              : parseEnvironment(data.environment) || existing.environment,
          audience: resolvedAudience,
          audienceNeedsReview:
            typeof data.audienceNeedsReview === "boolean"
              ? data.audienceNeedsReview
              : !data.audience
              ? true
              : existing.audienceNeedsReview,
          isPremium: typeof data.isPremium === "boolean" ? data.isPremium : existing.isPremium,
          published: typeof data.published === "boolean" ? data.published : existing.published,
          aiRulesEnabled: typeof data.aiRulesEnabled === "boolean" ? data.aiRulesEnabled : Boolean(existing.aiRulesEnabled),
          challengeMode:
            data.challengeMode === "ai_personalized" || data.challengeMode === "manual"
              ? normalizeChallengeMode(data.challengeMode)
              : existing.challengeMode,
          aiConfig:
            data.aiConfig && typeof data.aiConfig === "object"
              ? normalizeAiChallengeConfig(data.aiConfig)
              : existing.aiConfig,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : existing.sortOrder,
          thumbnailUrl: nextThumb,
          heroImageUrl: nextHero,
          customWorkouts: Array.isArray(data.customWorkouts) ? data.customWorkouts : existing.customWorkouts,
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : existing.updatedAt,
        });
      } else if (data?.title) {
        const totalDays = Number(data.totalDays || data.durationDays) || 30;
        const resolvedEnv =
          docId === "free_foundation_workout"
            ? "both"
            : parseEnvironment(data.environment) || parseEnvironment(data.category);
        const resolvedAudience = resolveItemAudience({
          id: docId,
          programId: docId,
          title: data.title,
          shortDescription: data.shortDescription,
          description: data.description,
          category: data.category,
          audience: data.audience,
        });
        const fallbackThumb = getProgramFallbackArtwork(
          { id: docId, programId: docId, title: String(data.title), category: String(data.category || ""), environment: resolvedEnv, audience: resolvedAudience },
          "thumbnail"
        );
        const fallbackHero = getProgramFallbackArtwork(
          { id: docId, programId: docId, title: String(data.title), category: String(data.category || ""), environment: resolvedEnv, audience: resolvedAudience },
          "hero"
        );
        const nextThumb = pickPreferredMediaUrl(data.thumbnailUrl, includeUnpublished ? "" : fallbackThumb, includeUnpublished);
        const nextHero = pickPreferredMediaUrl(data.heroImageUrl || data.thumbnailUrl, includeUnpublished ? "" : fallbackHero, includeUnpublished);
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
          environment: resolvedEnv,
          audience: resolvedAudience,
          audienceNeedsReview:
            typeof data.audienceNeedsReview === "boolean" ? data.audienceNeedsReview : !data.audience,
          isPremium: Boolean(data.isPremium),
          published: typeof data.published === "boolean" ? data.published : true,
          aiRulesEnabled: Boolean(data.aiRulesEnabled),
          challengeMode: normalizeChallengeMode(data.challengeMode),
          aiConfig:
            data.aiConfig && typeof data.aiConfig === "object"
              ? normalizeAiChallengeConfig(data.aiConfig)
              : undefined,
          sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : 100,
          thumbnailUrl: nextThumb,
          heroImageUrl: nextHero,
          routeView: typeof data.routeView === "string" && data.routeView.trim() ? data.routeView.trim() : `custom-program:${docId}`,
          isCoreFlagship: false,
          catalogGroup: data.catalogGroup === "academy" ? "academy" : "challenge",
          customWorkouts: Array.isArray(data.customWorkouts) ? data.customWorkouts : [],
          updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : undefined,
        });
      }
    }

    return Array.from(mergedMap.values()).sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }, [programsDocs, challengesDocs, includeUnpublished]);

  const programs = useMemo(
    () =>
      includeUnpublished
        ? allProgramsIncludingHidden
        : allProgramsIncludingHidden.filter(
            (p) =>
              p.published !== false &&
              isAudienceVisibleToUser(resolveItemAudience(p), userGender, isAdminUser)
          ),
    [allProgramsIncludingHidden, includeUnpublished, userGender, isAdminUser]
  );

  return {
    programs,
    allProgramsIncludingHidden,
    loading,
    error,
    retry,
  };
}
