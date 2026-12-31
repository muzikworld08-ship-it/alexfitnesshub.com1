import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs, limit, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import {
  CORE_PROGRAM_CATALOG_UI,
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
const CATALOG_STORAGE_KEY = "afh_catalog_snapshot_v1";
const CATALOG_STORAGE_MAX_AGE_MS = 10 * 60 * 1000;

let cachedProgramsDocs: Record<string, any> | null = null;
let cachedChallengesDocs: Record<string, any> | null = null;
let catalogCacheFetchedAt = 0;
let catalogCacheScopeKey = "";
const catalogCacheInvalidationListeners = new Set<() => void>();

function readCatalogStorageSnapshot(): {
  programs: Record<string, any>;
  challenges: Record<string, any>;
  fetchedAt: number;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const fetchedAt = Number(parsed.fetchedAt || 0);
    if (!fetchedAt || Date.now() - fetchedAt > CATALOG_STORAGE_MAX_AGE_MS) return null;
    return {
      programs: parsed.programs && typeof parsed.programs === "object" ? parsed.programs : {},
      challenges: parsed.challenges && typeof parsed.challenges === "object" ? parsed.challenges : {},
      fetchedAt,
    };
  } catch {
    return null;
  }
}

function writeCatalogStorageSnapshot(
  programs: Record<string, any>,
  challenges: Record<string, any>
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CATALOG_STORAGE_KEY,
      JSON.stringify({ programs, challenges, fetchedAt: Date.now() })
    );
  } catch {}
}

function clearCatalogStorageSnapshot(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CATALOG_STORAGE_KEY);
  } catch {}
}

// Hydrate in-memory cache from localStorage immediately on module load
const initialSnapshot = readCatalogStorageSnapshot();
if (initialSnapshot) {
  cachedProgramsDocs = initialSnapshot.programs;
  cachedChallengesDocs = initialSnapshot.challenges;
  catalogCacheFetchedAt = initialSnapshot.fetchedAt;
}

/**
 * Clears the in-memory & localStorage program catalog cache and triggers every mounted
 * `useProgramCatalog` hook (public Training Hub, Workouts tab, Home, etc.)
 * to fetch fresh cover images, published flags, and program metadata immediately.
 */
export function invalidateProgramCatalogCache(): void {
  cachedProgramsDocs = null;
  cachedChallengesDocs = null;
  catalogCacheFetchedAt = 0;
  catalogCacheScopeKey = "";
  clearCatalogStorageSnapshot();
  catalogCacheInvalidationListeners.forEach((listener) => {
    try {
      listener();
    } catch {}
  });
}

function pickPreferredMediaUrl(
  candidate: unknown,
  fallback: string,
  _allowEphemeralRaw: boolean = true
): string {
  // If the Firestore document explicitly set the field to empty string (""), respect the deletion!
  if (typeof candidate === "string") {
    const clean = candidate.trim();
    if (!clean) return "";
    if (clean.startsWith("data:") || clean.startsWith("blob:")) return "";
    return clean;
  }
  return fallback;
}

function isExplicitlyDeletedMedia(candidate: unknown, previousDeleted?: boolean): boolean {
  if (typeof candidate === "string") {
    const clean = candidate.trim();
    return clean === "" || clean.startsWith("data:") || clean.startsWith("blob:");
  }
  return Boolean(previousDeleted);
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
    clearCatalogStorageSnapshot();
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
      const programsQuery = query(collection(db, "programs"), limit(80));
      const challengesQuery = query(collection(db, "challenges"), limit(80));

      Promise.all([
        getDocs(programsQuery),
        getDocs(challengesQuery).catch((err) => {
          console.warn("[useProgramCatalog] challenges fetch warning:", err?.message || err);
          return null;
        }),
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
          cachedChallengesDocs = chalSnap ? nextChallenges : (cachedChallengesDocs || {});
          catalogCacheFetchedAt = Date.now();
          catalogCacheScopeKey = scopeKey;
          writeCatalogStorageSnapshot(nextPrograms, cachedChallengesDocs);
          setProgramsDocs(nextPrograms);
          setChallengesDocs(cachedChallengesDocs);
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
        const rawThumbCandidate = data.thumbnailUrl !== undefined ? data.thumbnailUrl : data.imageUrl;
        const rawHeroCandidate =
          data.heroImageUrl !== undefined
            ? data.heroImageUrl
            : data.imageUrl !== undefined
              ? data.imageUrl
              : data.thumbnailUrl;
        const nextThumb = pickPreferredMediaUrl(rawThumbCandidate, existing.thumbnailUrl || "");
        const nextHero = pickPreferredMediaUrl(rawHeroCandidate, existing.heroImageUrl || "");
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
          thumbnailDeleted: isExplicitlyDeletedMedia(rawThumbCandidate, existing.thumbnailDeleted),
          heroImageDeleted: isExplicitlyDeletedMedia(rawHeroCandidate, existing.heroImageDeleted),
          thumbnailStoragePath: typeof data.thumbnailStoragePath === "string" ? data.thumbnailStoragePath : existing.thumbnailStoragePath,
          heroImageStoragePath: typeof data.heroImageStoragePath === "string" ? data.heroImageStoragePath : existing.heroImageStoragePath,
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
        const nextThumb = pickPreferredMediaUrl(data.thumbnailUrl, "");
        const nextHero = pickPreferredMediaUrl(data.heroImageUrl !== undefined ? data.heroImageUrl : data.thumbnailUrl, "");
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
          thumbnailStoragePath: typeof data.thumbnailStoragePath === "string" ? data.thumbnailStoragePath : "",
          heroImageStoragePath: typeof data.heroImageStoragePath === "string" ? data.heroImageStoragePath : "",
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
        const rawThumbCandidate = data.thumbnailUrl !== undefined ? data.thumbnailUrl : data.imageUrl;
        const rawHeroCandidate =
          data.heroImageUrl !== undefined
            ? data.heroImageUrl
            : data.imageUrl !== undefined
              ? data.imageUrl
              : data.thumbnailUrl;
        const nextThumb = pickPreferredMediaUrl(rawThumbCandidate, existing.thumbnailUrl || "");
        const nextHero = pickPreferredMediaUrl(rawHeroCandidate, existing.heroImageUrl || "");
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
          thumbnailDeleted: isExplicitlyDeletedMedia(rawThumbCandidate, existing.thumbnailDeleted),
          heroImageDeleted: isExplicitlyDeletedMedia(rawHeroCandidate, existing.heroImageDeleted),
          thumbnailStoragePath: typeof data.thumbnailStoragePath === "string" ? data.thumbnailStoragePath : existing.thumbnailStoragePath,
          heroImageStoragePath: typeof data.heroImageStoragePath === "string" ? data.heroImageStoragePath : existing.heroImageStoragePath,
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
        const nextThumb = pickPreferredMediaUrl(data.thumbnailUrl, "");
        const nextHero = pickPreferredMediaUrl(data.heroImageUrl !== undefined ? data.heroImageUrl : data.thumbnailUrl, "");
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
          thumbnailStoragePath: typeof data.thumbnailStoragePath === "string" ? data.thumbnailStoragePath : "",
          heroImageStoragePath: typeof data.heroImageStoragePath === "string" ? data.heroImageStoragePath : "",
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
