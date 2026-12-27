import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Dumbbell,
  Eye,
  Flame,
  Footprints,
  HeartHandshake,
  Home,
  Lock,
  MapPin,
  Play,
  RefreshCw,
  Sparkles,
  Trophy,
  Unlock,
  X,
} from "lucide-react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import {
  FREE_FOUNDATION_PROGRAM,
  getCoreProgramCatalogEntry,
  getProgramFallbackArtwork,
  normalizeProgramCatalogKey,
  type ProgramCatalogEntry,
} from "../constants/programCatalog";
import {
  isAudienceVisibleToUser,
  normalizeUserGender,
  resolveItemAudience,
} from "../utils/audienceFilter";
import type { CardioProgramme } from "../types/cardio";
import { subscribePublishedCardioProgrammes } from "../services/cardioService";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import { safeStorageSet } from "../utils/iosCompat";
import { triggerHaptic } from "../platform/nativeBridge";
import {
  categorizeTrainingHubCatalog,
  isCatalogEntryFree,
  recommendTrainingForUser,
  resolvePrimaryActiveProgram,
  resolveProgramEnvironment,
  type ProgramRecommendation,
} from "../utils/trainingRecommendationEngine";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ChallengeListSkeleton } from "./SkeletonLoader";
import PremiumPaywall from "./PremiumPaywall";
import SwitchActiveProgramModal from "./SwitchActiveProgramModal";

type HubSectionTab =
  | "all"
  | "unjoined"
  | "recommended"
  | "home"
  | "gym"
  | "challenges"
  | "cardio"
  | "mobility";

const SECTION_TABS: Array<{ id: HubSectionTab; label: string }> = [
  { id: "all", label: "All Sections" },
  { id: "unjoined", label: "Not Joined Yet" },
  { id: "recommended", label: "Recommended" },
  { id: "home", label: "Home Workout" },
  { id: "gym", label: "Gym Programs" },
  { id: "challenges", label: "Challenges" },
  { id: "cardio", label: "Cardio" },
  { id: "mobility", label: "Mobility" },
];

export interface TrainingHubViewProps {
  setView?: (view: string) => void;
  embedded?: boolean;
}

function formatLocationLabel(entry: ProgramCatalogEntry): string {
  const env = resolveProgramEnvironment(entry);
  if (env === "home") return "Home";
  if (env === "gym") return "Gym";
  return "Home & Gym";
}

function sameProgram(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a === b || normalizeProgramCatalogKey(a) === normalizeProgramCatalogKey(b);
}

export default function TrainingHubView({
  setView: propSetView,
  embedded = false,
}: TrainingHubViewProps) {
  const {
    user,
    programProgress,
    activeProgramId,
    setActiveTrainingProgram,
    setView: contextSetView,
  } = useApp();
  const navigate = propSetView || contextSetView;
  const { programs, loading, error, retry } = useProgramCatalog(false);
  const isPaidMember = hasPaidAccess(user);
  const isAdmin = Boolean(
    user && (user.role === "admin" || (user.email && isEmailAdmin(user.email)))
  );
  const explicitUserGender = useMemo(
    () =>
      normalizeUserGender(
        user?.gender ||
          (user?.workoutTrack === "female"
            ? "Female"
            : user?.workoutTrack === "male"
              ? "Male"
              : "")
      ),
    [user]
  );

  const [sectionTab, setSectionTab] = useState<HubSectionTab>("all");
  const [unjoinedFilter, setUnjoinedFilter] = useState<"all" | "gym" | "home" | "challenge">("all");
  const [cardioProgrammes, setCardioProgrammes] = useState<CardioProgramme[]>([]);
  const [lockedPreviewEntry, setLockedPreviewEntry] = useState<ProgramCatalogEntry | null>(null);
  const [lockedPaywallTitle, setLockedPaywallTitle] = useState<string | null>(null);
  const [pendingSwitchEntry, setPendingSwitchEntry] = useState<ProgramCatalogEntry | null>(null);

  useEffect(() => {
    const unsub = subscribePublishedCardioProgrammes(
      (list) => {
        setCardioProgrammes(Array.isArray(list) ? list : []);
      },
      () => {
        // Offline / empty live programmes safely fallback to built-in cardio tracker
      }
    );
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  const allCatalogPrograms = useMemo(() => {
    const hasFree = programs.some(
      (p) => p.id === FREE_FOUNDATION_PROGRAM.id || isCatalogEntryFree(p)
    );
    const merged = hasFree ? programs : [FREE_FOUNDATION_PROGRAM, ...programs];
    return merged.filter(
      (p) =>
        p &&
        p.published !== false &&
        (isAdmin ||
          !explicitUserGender ||
          isAudienceVisibleToUser(resolveItemAudience(p), explicitUserGender, false))
    );
  }, [programs, explicitUserGender, isAdmin]);

  const recommendationResult = useMemo(
    () => recommendTrainingForUser(user, allCatalogPrograms, { isPaidMember }),
    [user, allCatalogPrograms, isPaidMember]
  );

  const categorized = useMemo(
    () => categorizeTrainingHubCatalog(allCatalogPrograms, cardioProgrammes, user, isAdmin),
    [allCatalogPrograms, cardioProgrammes, user, isAdmin]
  );

  const primaryActive = useMemo(
    () => resolvePrimaryActiveProgram(programProgress, activeProgramId),
    [programProgress, activeProgramId]
  );

  const primaryActiveCatalogEntry = useMemo(() => {
    if (!primaryActive) return null;
    return (
      allCatalogPrograms.find(
        (p) =>
          sameProgram(p.progressKey, primaryActive.programId) ||
          sameProgram(p.id, primaryActive.programId)
      ) || getCoreProgramCatalogEntry(primaryActive.programId)
    );
  }, [primaryActive, allCatalogPrograms]);

  const { joinedPrograms, unjoinedPrograms } = useMemo(() => {
    const joined: ProgramCatalogEntry[] = [];
    const unjoined: ProgramCatalogEntry[] = [];
    for (const entry of allCatalogPrograms) {
      const targetKey = entry.progressKey || entry.id;
      const progress = programProgress?.[targetKey] || programProgress?.[entry.id];
      const isActivePrimary = Boolean(
        primaryActive && sameProgram(primaryActive.programId, targetKey)
      );
      const hasJoined = Boolean(
        isActivePrimary ||
          (progress?.enrolled &&
            (progress.hasJoined ||
              progress.enrolledByUser ||
              (progress.completedWorkoutIds && progress.completedWorkoutIds.length > 0) ||
              (progress.progressPercent && progress.progressPercent > 0)))
      );
      if (hasJoined) {
        joined.push(entry);
      } else {
        unjoined.push(entry);
      }
    }
    joined.sort((a, b) => {
      const aKey = a.progressKey || a.id;
      const bKey = b.progressKey || b.id;
      const aPrimary = primaryActive && sameProgram(primaryActive.programId, aKey) ? 0 : 1;
      const bPrimary = primaryActive && sameProgram(primaryActive.programId, bKey) ? 0 : 1;
      return aPrimary - bPrimary;
    });
    return { joinedPrograms: joined, unjoinedPrograms: unjoined };
  }, [allCatalogPrograms, programProgress, primaryActive]);

  const filteredUnjoinedPrograms = useMemo(() => {
    return unjoinedPrograms.filter((prog) => {
      if (unjoinedFilter === "all") return true;
      const env = resolveProgramEnvironment(prog);
      const cat = String(prog.category || "").toLowerCase();
      if (unjoinedFilter === "gym") return env === "gym" || env === "both";
      if (unjoinedFilter === "home") return env === "home" || env === "both";
      return (
        prog.catalogGroup === "challenge" ||
        cat.includes("challenge") ||
        cat.includes("transformation") ||
        cat.includes("combat")
      );
    });
  }, [unjoinedPrograms, unjoinedFilter]);

  const recommendationById = useMemo(() => {
    const map = new Map<string, ProgramRecommendation>();
    for (const rec of recommendationResult.allRanked) {
      map.set(rec.program.id, rec);
    }
    return map;
  }, [recommendationResult.allRanked]);

  const navigateToProgramRoute = (entry: ProgramCatalogEntry) => {
    void triggerHaptic("light");
    if (entry.routeView === "free-workout") {
      navigate("free-workout");
      return;
    }
    if (entry.routeView === "cardio") {
      navigate("cardio");
      return;
    }
    if (!entry.isCoreFlagship || entry.routeView.startsWith("custom-program:")) {
      safeStorageSet("afh_selected_custom_program_id", entry.id);
      navigate("custom-program");
      return;
    }
    navigate(entry.routeView);
  };

  const activateAndOpenProgram = async (entry: ProgramCatalogEntry) => {
    const progressKey = entry.progressKey || entry.id;
    await setActiveTrainingProgram(progressKey, {
      programId: progressKey,
      programTitle: entry.title,
      category: entry.category,
      imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
      viewName: entry.routeView.startsWith("custom-program:")
        ? "custom-program"
        : entry.routeView,
      totalWorkouts: entry.totalDays || 30,
    });
    navigateToProgramRoute(entry);
  };

  const handleViewProgram = (entry: ProgramCatalogEntry) => {
    const free = isCatalogEntryFree(entry);
    if (!free && !isPaidMember) {
      setLockedPreviewEntry(entry);
      return;
    }
    // Browsing/viewing does NOT replace user's current active program
    navigateToProgramRoute(entry);
  };

  const handleStartOrSelectProgram = async (entry: ProgramCatalogEntry) => {
    const free = isCatalogEntryFree(entry);
    if (!free && !isPaidMember) {
      setLockedPaywallTitle(entry.title);
      return;
    }

    const targetKey = entry.progressKey || entry.id;
    const isAlreadyPrimary = Boolean(
      primaryActive && sameProgram(primaryActive.programId, targetKey)
    );

    if (isAlreadyPrimary) {
      navigateToProgramRoute(entry);
      return;
    }

    if (primaryActive) {
      setPendingSwitchEntry(entry);
      return;
    }

    await activateAndOpenProgram(entry);
  };

  if (lockedPaywallTitle && !isPaidMember) {
    return (
      <PremiumPaywall
        title={`Unlock ${lockedPaywallTitle}`}
        subtitle="Upgrade to Elite Premium to start this structured challenge with full daily progression, or continue training free anytime."
        badge="Elite Premium Access"
        benefits={[
          "90-Day Immortal, 180-Day Home & 5-Month Belly Fat Shred",
          explicitUserGender === "Male"
            ? "Posture & Vitality, Men's Immortal 90 & Hybrid Warrior 180"
            : explicitUserGender === "Female"
              ? "Posture Correction, Women Confidence & Toning Track"
              : "Posture Correction, Transformation Tracks & Hybrid Warrior 180",
          "Programs & Academy full movement instruction library",
          "Personalized daily plan synced to your training days",
          "Full Nutrition Hub & 24/7 AI Fitness Coach",
        ]}
        onSubscribe={() => {
          const label = lockedPaywallTitle;
          setLockedPaywallTitle(null);
          redirectToUpgradePricing(label, navigate);
        }}
        onMaybeLater={() => setLockedPaywallTitle(null)}
        secondaryAction={{
          label: "Start Free Foundation Workout",
          onClick: () => {
            setLockedPaywallTitle(null);
            navigate("free-workout");
          },
        }}
      />
    );
  }

  const renderProgramCard = (
    entry: ProgramCatalogEntry,
    emphasizeMatch = false,
    bannerTop = false
  ) => {
    const isFree = isCatalogEntryFree(entry);
    const isUnlocked = isFree || isPaidMember;
    const targetKey = entry.progressKey || entry.id;
    const progress =
      programProgress?.[targetKey] || programProgress?.[entry.id];
    const isActivePrimary = Boolean(
      primaryActive && sameProgram(primaryActive.programId, targetKey)
    );
    const isEnrolledHistory = Boolean(
      isUnlocked &&
        progress?.enrolled &&
        (progress.hasJoined ||
          progress.enrolledByUser ||
          (progress.completedWorkoutIds && progress.completedWorkoutIds.length > 0) ||
          (progress.progressPercent && progress.progressPercent > 0))
    );
    const pct = Math.min(100, Math.max(0, Math.round(progress?.progressPercent || 0)));
    const currentDay = Math.max(1, progress?.currentDay || 1);
    const rec = recommendationById.get(entry.id);
    const locationLabel = formatLocationLabel(entry);
    const bannerFallback = getProgramFallbackArtwork(entry, "hero");
    const thumbFallback = getProgramFallbackArtwork(entry, "thumbnail");
    const bannerSrc = entry.heroImageUrl || entry.thumbnailUrl || bannerFallback;

    return (
      <article
        key={entry.id}
        className={`w-full max-w-full min-w-0 overflow-hidden rounded-2xl border transition-all shadow-xs ${
          bannerTop ? "" : "p-4 space-y-3"
        } ${
          isActivePrimary
            ? "bg-[var(--surface)] border-[#E10600] ring-1 ring-[#E10600]/30"
            : emphasizeMatch
              ? "bg-[var(--surface)] border-[#D4AF37]/60"
              : isFree
                ? "bg-[var(--surface)] border-emerald-500/35"
                : "bg-[var(--surface)] border-[var(--line)]"
        }`}
      >
        {bannerTop ? (
          <>
            <div className="relative w-full aspect-[16/9] sm:aspect-[21/9] bg-[var(--surface-2)] overflow-hidden">
              {bannerSrc ? (
                <img
                  src={bannerSrc}
                  alt={entry.title}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (bannerFallback && e.currentTarget.src !== bannerFallback) {
                      e.currentTarget.src = bannerFallback;
                    }
                  }}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[var(--surface-2)] text-[var(--fg-muted)]">
                  <Dumbbell className="w-10 h-10 opacity-40" />
                </div>
              )}
              {!isUnlocked && (
                <span
                  aria-label="Premium locked"
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/75 border border-[#D4AF37]/80 text-[#F4D06F] flex items-center justify-center shadow-sm"
                >
                  <Lock className="w-4 h-4" />
                </span>
              )}
            </div>

            <div className="p-4 space-y-3 min-w-0">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                  <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)]">
                    {entry.category}
                  </span>
                  {isFree ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                      <Unlock className="w-3 h-3" />
                      <span>Free Access</span>
                    </span>
                  ) : isUnlocked ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-[#F4D06F]">
                      <Crown className="w-3 h-3" />
                      <span>Premium · Unlocked</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/40 text-amber-700 dark:text-[#F4D06F]">
                      <Lock className="w-3 h-3" />
                      <span>Premium · Locked</span>
                    </span>
                  )}
                  {isActivePrimary && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E10600]/15 border border-[#E10600]/45 text-[#E10600]">
                      <Flame className="w-3 h-3" />
                      <span>Active</span>
                    </span>
                  )}
                  {entry.challengeMode === "ai_personalized" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E10600]/10 border border-[#E10600]/30 text-[#E10600]">
                      <Sparkles className="w-3 h-3" />
                      <span>AI Personalized</span>
                    </span>
                  )}
                </div>

                <h3 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] leading-tight break-words">
                  {entry.title}
                </h3>

                <p className="text-xs text-[var(--fg-muted)] leading-relaxed line-clamp-2 break-words">
                  {entry.shortDescription || entry.description}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-bold text-[var(--fg-muted)]">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]">
                    {locationLabel === "Gym" ? (
                      <Dumbbell className="w-3 h-3 text-[#E10600]" />
                    ) : locationLabel === "Home" ? (
                      <Home className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <MapPin className="w-3 h-3 text-[var(--primary)]" />
                    )}
                    <span>{locationLabel}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]">
                    {entry.difficulty}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] tabular-nums">
                    {entry.duration}
                  </span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-start gap-3.5">
            <div className="relative shrink-0">
              <ProgramThumbnailImage
                src={entry.thumbnailUrl}
                fallbackSrc={thumbFallback}
                alt={entry.title}
                sizeClassName="w-20 h-20 sm:w-24 sm:h-24"
              />
              {!isUnlocked && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-2xl bg-black/50 flex items-center justify-center"
                >
                  <span className="w-8 h-8 rounded-full bg-[#171719]/90 border border-[#D4AF37]/70 text-[#F4D06F] flex items-center justify-center">
                    <Lock className="w-4 h-4" />
                  </span>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)]">
                  {entry.category}
                </span>
                {isFree ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                    <Unlock className="w-3 h-3" />
                    <span>Free Access</span>
                  </span>
                ) : isUnlocked ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-[#F4D06F]">
                    <Crown className="w-3 h-3" />
                    <span>Premium · Unlocked</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/40 text-amber-700 dark:text-[#F4D06F]">
                    <Lock className="w-3 h-3" />
                    <span>Premium · Locked</span>
                  </span>
                )}
                {isActivePrimary && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E10600]/15 border border-[#E10600]/45 text-[#E10600]">
                    <Flame className="w-3 h-3" />
                    <span>Active</span>
                  </span>
                )}
                {entry.challengeMode === "ai_personalized" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E10600]/10 border border-[#E10600]/30 text-[#E10600]">
                    <Sparkles className="w-3 h-3" />
                    <span>AI Personalized</span>
                  </span>
                )}
              </div>

              <h3 className="text-base font-black uppercase tracking-tight text-[var(--fg)] leading-snug break-words">
                {entry.title}
              </h3>

              <p className="text-xs text-[var(--fg-muted)] leading-relaxed line-clamp-2 break-words">
                {entry.shortDescription || entry.description}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-bold text-[var(--fg-muted)]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]">
                  {locationLabel === "Gym" ? (
                    <Dumbbell className="w-3 h-3 text-[#E10600]" />
                  ) : locationLabel === "Home" ? (
                    <Home className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <MapPin className="w-3 h-3 text-[var(--primary)]" />
                  )}
                  <span>{locationLabel}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]">
                  {entry.difficulty}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] tabular-nums">
                  {entry.duration}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className={bannerTop ? "px-4 pb-4 space-y-3 min-w-0" : "space-y-3 min-w-0"}>
        {emphasizeMatch && rec && rec.reasons.length > 0 && (
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5 space-y-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-[var(--primary)]">
              Why this fits your answers ({rec.matchPercentage}% match)
            </p>
            <ul className="space-y-0.5 text-[11px] text-[var(--fg)]">
              {rec.reasons.slice(0, 2).map((reason) => (
                <li key={reason} className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {isEnrolledHistory && (
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--fg-muted)] tabular-nums">
              <span>Saved Progress · Day {currentDay}</span>
              <span className="text-[var(--fg)]">{pct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
              <div
                className="h-full bg-[#E10600] rounded-full transition-all duration-300"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => handleViewProgram(entry)}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--fg-muted)] text-[var(--fg)] text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>View</span>
          </button>

          <button
            type="button"
            onClick={() => void handleStartOrSelectProgram(entry)}
            className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.99] ${
              !isUnlocked
                ? "bg-amber-500/15 border border-amber-500/50 text-amber-800 dark:text-[#F4D06F] hover:bg-amber-500/25"
                : isActivePrimary
                  ? "bg-[#E10600] hover:bg-[#C00500] text-white shadow-sm"
                  : "bg-[var(--primary)] hover:opacity-95 text-white shadow-sm"
            }`}
          >
            {!isUnlocked ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Unlock Premium</span>
              </>
            ) : isActivePrimary ? (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Continue Training</span>
              </>
            ) : isEnrolledHistory ? (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Set Active &amp; Resume</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Program</span>
              </>
            )}
          </button>
        </div>
        </div>
      </article>
    );
  };

  const joinedIdSet = new Set(joinedPrograms.map((p) => p.id));
  const otherJoinedPrograms = joinedPrograms.filter(
    (p) => !(primaryActive && sameProgram(primaryActive.programId, p.progressKey || p.id))
  );
  const primaryRec =
    (joinedPrograms.length > 0
      ? recommendationResult.allRanked.find((r) => !joinedIdSet.has(r.program.id))
      : null) || recommendationResult.primaryRecommendation;
  const secondaryRecs = recommendationResult.allRanked
    .filter((r) => r.program.id !== primaryRec?.program.id && !joinedIdSet.has(r.program.id))
    .slice(0, 2);
  const showSection = (id: HubSectionTab) => sectionTab === "all" || sectionTab === id;

  return (
    <div
      id="training-hub-root"
      className={`${embedded ? "w-full" : "min-h-screen w-full"} bg-transparent text-[var(--fg)] overflow-x-hidden`}
    >
      {!embedded && <GymPageBackdrop tone="obsidian" />}

      <div className={`max-w-3xl mx-auto px-4 ${embedded ? "pt-3 pb-8" : "pt-4 pb-14"} space-y-5`}>
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[var(--line)]">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-widest text-[var(--primary)]">
              Training Hub
            </p>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--header-color)] leading-tight">
              Your Training System
            </h1>
            <p className="text-xs text-[var(--fg-muted)] mt-0.5">
              {isPaidMember
                ? "Personalized match + full access to every Free & Premium program."
                : "Personalized recommendation + Free starter plans and full Premium preview."}
            </p>
          </div>
          {!isPaidMember ? (
            <button
              type="button"
              onClick={() => redirectToUpgradePricing("Training Hub Premium Library", navigate)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm"
            >
              <Crown className="w-3.5 h-3.5 text-[#F4D06F]" />
              <span>Upgrade</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-black uppercase tracking-wider">
              <Crown className="w-3.5 h-3.5" />
              <span>Elite Unlocked</span>
            </span>
          )}
        </header>

        {/* Active Training Selection Summary Banner */}
        {primaryActive ? (
          <section
            aria-label="Active Training Program"
            className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-950 to-red-950 border border-slate-800 text-white p-4 sm:p-5 space-y-3.5 shadow-lg"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E10600]/25 border border-[#E10600]/50 text-red-200 text-[10px] font-black uppercase tracking-wider">
                <Flame className="w-3.5 h-3.5 text-[#E10600]" />
                <span>Primary Active Program</span>
              </span>
              <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                {primaryActiveCatalogEntry?.duration || `${primaryActive.totalWorkouts || 30} Days`}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1 flex-1">
                <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white leading-snug">
                  {primaryActive.programTitle}
                </h2>
                <p className="text-xs text-slate-300 font-medium">
                  Day {Math.max(1, primaryActive.currentDay || 1)}
                  {primaryActive.currentWeek ? ` · Week ${primaryActive.currentWeek}` : ""}
                  {primaryActive.lastStoppedWorkoutName
                    ? ` · ${primaryActive.lastStoppedWorkoutName}`
                    : ""}
                </p>

                <div className="pt-1.5 space-y-1 max-w-md">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 tabular-nums">
                    <span>Completion Progress</span>
                    <span className="font-bold text-white">
                      {Math.min(100, Math.max(0, Math.round(primaryActive.progressPercent || 0)))}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#E10600] to-amber-400 transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(5, Math.round(primaryActive.progressPercent || 0))
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (primaryActiveCatalogEntry) {
                      navigateToProgramRoute(primaryActiveCatalogEntry);
                    } else if (primaryActive.viewName) {
                      navigate(primaryActive.viewName);
                    }
                  }}
                  className="min-h-[48px] px-5 rounded-2xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Continue Training</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl bg-[var(--surface)] border border-dashed border-[var(--line)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                No Active Program Selected Yet
              </p>
              <p className="text-xs text-[var(--fg-muted)]">
                Choose your recommended plan below or pick any Free or unlocked training program to begin.
              </p>
            </div>
            {recommendationResult.bestFreeOption && (
              <button
                type="button"
                onClick={() => void handleStartOrSelectProgram(recommendationResult.bestFreeOption!.program)}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
              >
                Start Free Plan
              </button>
            )}
          </section>
        )}

        {/* Primary Entry Point: PREMIUM TRAINING HUB -> AI COACH */}
        <section
          aria-label="AI Coach Assistant"
          className="rounded-3xl bg-[var(--surface)] border border-[#D4AF37]/50 p-4 sm:p-5 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#171717] to-[#E10600] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)]">
                    AI COACH
                  </h2>
                  {isPaidMember ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                      <Crown className="w-3 h-3" />
                      <span>Premium · Active</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-[#F4D06F] text-[10px] font-black uppercase tracking-wider">
                      <Lock className="w-3 h-3" />
                      <span>Premium Feature</span>
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-[var(--fg)]">
                  Your personal training assistant.
                </p>
                <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                  Get instant workout adaptations, form tweaks, meal &amp; macro swaps, and recovery coaching synced with your active program and nutrition goals.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                if (!isPaidMember) {
                  setLockedPaywallTitle("24/7 AI Coach");
                  return;
                }
                navigate("coach");
              }}
              className={`min-h-[46px] px-5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition ${
                isPaidMember
                  ? "bg-[#E10600] hover:bg-[#C00500] text-white shadow-sm"
                  : "bg-amber-500/15 border border-amber-500/50 text-amber-800 dark:text-[#F4D06F] hover:bg-amber-500/25"
              }`}
            >
              {isPaidMember ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Open AI Coach</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Unlock AI Coach</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Section Filter Bar */}
        <div
          role="tablist"
          aria-label="Training Hub Sections"
          className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
        >
          {SECTION_TABS.map((tab) => {
            const active = sectionTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSectionTab(tab.id)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-black whitespace-nowrap cursor-pointer transition ${
                  active
                    ? "bg-[#E10600] border-[#E10600] text-white shadow-xs"
                    : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Sync Error Notice */}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#E10600]/45 bg-[#E10600]/10 p-4 flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 text-[#E10600] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--fg)]">
                  Unable to sync latest program updates
                </p>
                <p className="text-[11px] text-[var(--fg-muted)] truncate">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={retry}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] text-white text-xs font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {loading && allCatalogPrograms.length === 0 ? (
          <ChallengeListSkeleton count={4} />
        ) : (
          <div className="space-y-6">
            {/* 0A. ADDITIONAL JOINED CHALLENGES (KEPT DISTINCT FROM UNJOINED) */}
            {sectionTab === "all" && otherJoinedPrograms.length > 0 && (
              <section id="hub-joined-challenges" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    <span>Your Joined Challenges</span>
                  </h2>
                  <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
                    {otherJoinedPrograms.length} joined
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {otherJoinedPrograms.map((prog) => renderProgramCard(prog))}
                </div>
              </section>
            )}

            {/* 0B. DEDICATED SECTION FOR CHALLENGES USER HASN'T JOINED YET */}
            {showSection("unjoined") && (
              <section
                id="hub-unjoined-challenges"
                className="rounded-3xl border border-[var(--line)] bg-[var(--surface)]/75 p-4 sm:p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-[#E10600]" />
                      <span>Challenges You Haven&apos;t Joined Yet</span>
                    </h2>
                    <p className="text-xs text-[var(--fg-muted)]">
                      All available challenges and programs tailored to your profile that you haven&apos;t started yet.
                    </p>
                  </div>
                  <span className="self-start sm:self-center px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-black text-[var(--fg)] tabular-nums shrink-0">
                    {unjoinedPrograms.length} available
                  </span>
                </div>

                {unjoinedPrograms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: `All (${unjoinedPrograms.length})` },
                        { id: "gym", label: "Gym" },
                        { id: "home", label: "Home" },
                        { id: "challenge", label: "Challenges" },
                      ] as const
                    ).map((pill) => {
                      const active = unjoinedFilter === pill.id;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          onClick={() => setUnjoinedFilter(pill.id)}
                          className={`min-h-[34px] px-3 py-1 rounded-lg border text-[11px] font-black uppercase tracking-wider cursor-pointer transition ${
                            active
                              ? "bg-[#E10600] border-[#E10600] text-white"
                              : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                          }`}
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredUnjoinedPrograms.length > 0 ? (
                  <div className="grid grid-cols-1 gap-3">
                    {filteredUnjoinedPrograms.map((prog) => renderProgramCard(prog))}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] p-5 text-center space-y-1">
                    <p className="text-sm font-black text-[var(--fg)]">
                      {unjoinedPrograms.length === 0
                        ? "You've joined every available challenge!"
                        : "No unjoined challenges match this filter."}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {unjoinedPrograms.length === 0
                        ? "Continue your active challenge above or explore cardio and mobility workouts below."
                        : "Try switching back to All to see every unjoined program available for your account."}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* 1. RECOMMENDED FOR YOU */}
            {showSection("recommended") && primaryRec && (
              <section id="hub-recommended" className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-[#E10600]" />
                      <span>Recommended For You</span>
                    </h2>
                    <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                      {primaryRec.badgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Built from your saved goals, experience level, training location, equipment, and weekly days. You can choose this match or explore any other option below.
                  </p>
                </div>

                {/* User Onboarding Summary Strip */}
                <div className="flex flex-wrap gap-1.5">
                  {recommendationResult.profileSummaryChips.map((chip) => (
                    <span
                      key={chip}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)]"
                    >
                      {chip}
                    </span>
                  ))}
                </div>

                {/* Top Recommendation Spotlight */}
                <div className="rounded-3xl border-2 border-[#E10600]/70 bg-gradient-to-br from-[var(--surface)] via-[var(--surface)] to-[#E10600]/8 p-4 sm:p-5 space-y-3.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#E10600] text-white text-[10px] font-black uppercase tracking-wider">
                      Best Personal Match · {primaryRec.matchPercentage}%
                    </span>
                    <span className="text-[11px] font-bold text-[var(--fg-muted)]">
                      {formatLocationLabel(primaryRec.program)} · {primaryRec.program.duration}
                    </span>
                  </div>

                  {renderProgramCard(primaryRec.program, true, true)}

                  {!primaryRec.isFree &&
                    !isPaidMember &&
                    recommendationResult.bestFreeOption &&
                    recommendationResult.bestFreeOption.program.id !== primaryRec.program.id && (
                      <div className="rounded-2xl bg-[var(--surface-2)] border border-emerald-500/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            Start Immediately For Free
                          </p>
                          <p className="text-xs text-[var(--fg-muted)]">
                            Begin with {recommendationResult.bestFreeOption.program.title} (matched to {recommendationResult.profile.locationLabel}) while browsing Premium tracks.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleStartOrSelectProgram(
                              recommendationResult.bestFreeOption!.program
                            )
                          }
                          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
                        >
                          Start Free Now
                        </button>
                      </div>
                    )}
                </div>

                {/* Alternative Personalized Options */}
                {secondaryRecs.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
                      More Strong Matches For Your Profile
                    </p>
                    <div className="grid grid-cols-1 gap-3">
                      {secondaryRecs.map((alt) => renderProgramCard(alt.program, true))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 2. HOME WORKOUT */}
            {showSection("home") && categorized.homeWorkouts.length > 0 && (
              <section id="hub-home-workout" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <Home className="w-5 h-5 text-emerald-500" />
                    <span>Home Workout</span>
                  </h2>
                  <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
                    {categorized.homeWorkouts.length} options
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {categorized.homeWorkouts.map((prog) => renderProgramCard(prog))}
                </div>
              </section>
            )}

            {/* 3. GYM PROGRAMS */}
            {showSection("gym") && categorized.gymPrograms.length > 0 && (
              <section id="hub-gym-programs" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <Dumbbell className="w-5 h-5 text-[#E10600]" />
                    <span>Gym Programs</span>
                  </h2>
                  <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
                    {categorized.gymPrograms.length} options
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {categorized.gymPrograms.map((prog) => renderProgramCard(prog))}
                </div>
              </section>
            )}

            {/* 4. FITNESS CHALLENGES */}
            {showSection("challenges") && categorized.fitnessChallenges.length > 0 && (
              <section id="hub-fitness-challenges" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-amber-500" />
                    <span>Fitness Challenges</span>
                  </h2>
                  <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
                    {categorized.fitnessChallenges.length} challenges
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {categorized.fitnessChallenges.map((prog) => renderProgramCard(prog))}
                </div>
              </section>
            )}

            {/* 5. CARDIO TRAINING */}
            {showSection("cardio") && (
              <section id="hub-cardio-training" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <Footprints className="w-5 h-5 text-[var(--primary)]" />
                    <span>Cardio Training</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate("cardio")}
                    className="text-xs font-black text-[var(--primary)] hover:underline cursor-pointer"
                  >
                    Open Cardio Center
                  </button>
                </div>

                {/* Built-in Free GPS & Interval Cardio Tracker Card */}
                <article className="rounded-2xl border border-emerald-500/40 bg-[var(--surface)] p-4 space-y-3 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)]">
                          Cardio &amp; GPS Tracking
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                          <Unlock className="w-3 h-3" />
                          <span>Free Access</span>
                        </span>
                      </div>
                      <h3 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
                        Outdoor &amp; Treadmill Cardio Tracker
                      </h3>
                      <p className="text-xs text-[var(--fg-muted)]">
                        Live GPS runs, walks, rides, distance logs, pacing milestones, and community cardio feed.
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)]">
                          Home &amp; Outdoors
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)]">
                          All Levels
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)]">
                          Flexible Duration
                        </span>
                      </div>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/12 border border-[var(--primary)]/30 flex items-center justify-center shrink-0">
                      <Activity className="w-6 h-6 text-[var(--primary)]" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("cardio")}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start Cardio Session</span>
                  </button>
                </article>

                {categorized.cardioTraining.length > 0 && (
                  <div className="grid grid-cols-1 gap-3">
                    {categorized.cardioTraining.map((prog) => renderProgramCard(prog))}
                  </div>
                )}
              </section>
            )}

            {/* 6. MOBILITY AND RECOVERY */}
            {showSection("mobility") && categorized.mobilityAndRecovery.length > 0 && (
              <section id="hub-mobility-recovery" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                    <HeartHandshake className="w-5 h-5 text-emerald-500" />
                    <span>Mobility and Recovery</span>
                  </h2>
                  <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
                    {categorized.mobilityAndRecovery.length} programs
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {categorized.mobilityAndRecovery.map((prog) => renderProgramCard(prog))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Locked Premium Preview Drawer / Modal (triggered by "View" on locked program) */}
      {lockedPreviewEntry && !isPaidMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="locked-preview-title"
          className="fixed inset-0 z-[145] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl overflow-hidden text-[var(--fg)]">
            <div className="p-4 sm:p-5 border-b border-[var(--line)] flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-[#F4D06F] text-[10px] font-black uppercase tracking-wider">
                  <Lock className="w-3 h-3" />
                  <span>Premium · Locked Preview</span>
                </span>
                <h2
                  id="locked-preview-title"
                  className="text-lg font-black uppercase tracking-tight text-[var(--fg)] leading-snug"
                >
                  {lockedPreviewEntry.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setLockedPreviewEntry(null)}
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[var(--fg-muted)] leading-relaxed">
                {lockedPreviewEntry.description || lockedPreviewEntry.shortDescription}
              </p>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
                  <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                    Duration
                  </span>
                  <span className="text-xs font-black text-[var(--fg)] mt-0.5 block">
                    {lockedPreviewEntry.duration}
                  </span>
                </div>
                <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
                  <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                    Level
                  </span>
                  <span className="text-xs font-black text-[var(--fg)] mt-0.5 block truncate">
                    {lockedPreviewEntry.difficulty}
                  </span>
                </div>
                <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5">
                  <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                    Location
                  </span>
                  <span className="text-xs font-black text-[var(--fg)] mt-0.5 block">
                    {formatLocationLabel(lockedPreviewEntry)}
                  </span>
                </div>
              </div>

              {recommendationById.get(lockedPreviewEntry.id)?.reasons?.length ? (
                <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1">
                  <p className="text-[10px] font-black uppercase tracking-wider text-[var(--primary)]">
                    Personal Fit
                  </p>
                  {recommendationById
                    .get(lockedPreviewEntry.id)!
                    .reasons.map((r) => (
                      <p key={r} className="text-xs text-[var(--fg)] flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{r}</span>
                      </p>
                    ))}
                </div>
              ) : null}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const title = lockedPreviewEntry.title;
                    setLockedPreviewEntry(null);
                    redirectToUpgradePricing(title, navigate);
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-[#F4D06F]" />
                  <span>Upgrade to Unlock Full Program</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLockedPreviewEntry(null);
                    navigate("free-workout");
                  }}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
                >
                  Train With Free Foundation Instead
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Program Switch Confirmation Modal */}
      <SwitchActiveProgramModal
        open={Boolean(pendingSwitchEntry)}
        currentProgramTitle={primaryActive?.programTitle || "Current Program"}
        currentProgramDay={primaryActive?.currentDay || 1}
        currentProgramPercent={primaryActive?.progressPercent || 0}
        nextProgramTitle={pendingSwitchEntry?.title || ""}
        nextProgramDuration={pendingSwitchEntry?.duration}
        onCancel={() => setPendingSwitchEntry(null)}
        onConfirm={() => {
          const target = pendingSwitchEntry;
          setPendingSwitchEntry(null);
          if (target) {
            void activateAndOpenProgram(target);
          }
        }}
      />
    </div>
  );
}
