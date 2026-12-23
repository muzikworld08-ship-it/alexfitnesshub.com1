import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronRight, Dumbbell, Home, Lock, RefreshCw, Sparkles, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { FREE_FOUNDATION_PROGRAM, getCoreProgramCatalogEntry, type ProgramCatalogEntry, type ProgramEnvironment } from "../constants/programCatalog";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ChallengeListSkeleton } from "./SkeletonLoader";
import { safeStorageGet, safeStorageSet } from "../utils/iosCompat";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import PremiumPaywall from "./PremiumPaywall";

export interface ChallengesHubViewProps {
  setView?: (view: string) => void;
  embedded?: boolean;
}

export default function ChallengesHubView({
  setView: propSetView,
  embedded = false
}: ChallengesHubViewProps) {
  const { user, programProgress, setView: contextSetView } = useApp();
  const navigate = propSetView || contextSetView;
  const { programs, loading, error, retry } = useProgramCatalog(false);
  const isPaidMember = hasPaidAccess(user);
  const [lockedProgramTitle, setLockedProgramTitle] = useState<string | null>(null);
  const bannerStorageKey = `afh_prem_challenges_unlocked_${user?.uid || "user"}`;
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return safeStorageGet(bannerStorageKey) === "1";
    } catch {
      return false;
    }
  });

  const envStorageKey = "afh_challenges_env";
  const [selectedEnv, setSelectedEnv] = useState<"home" | "gym">(() => {
    try {
      const saved = window.sessionStorage.getItem(envStorageKey) || safeStorageGet(envStorageKey);
      if (saved === "gym" || saved === "home") return saved;
    } catch {}
    return "home";
  });

  const handleSelectEnv = (env: "home" | "gym") => {
    setSelectedEnv(env);
    try {
      window.sessionStorage.setItem(envStorageKey, env);
    } catch {}
    safeStorageSet(envStorageKey, env);
  };

  // Ensure the free foundation workout appears in the browsable catalog if not already present
  const catalogList: ProgramCatalogEntry[] = useMemo(() => {
    const hasFree = programs.some(
      (p) => p.id === FREE_FOUNDATION_PROGRAM.id || p.isPremium === false
    );
    const fullList = hasFree ? programs : [FREE_FOUNDATION_PROGRAM, ...programs];

    const resolveEnv = (p: ProgramCatalogEntry): ProgramEnvironment => {
      if (p.id === FREE_FOUNDATION_PROGRAM.id || p.programId === FREE_FOUNDATION_PROGRAM.id) {
        return "both";
      }
      if (p.environment === "home" || p.environment === "gym" || p.environment === "both") {
        return p.environment;
      }
      const core = getCoreProgramCatalogEntry(p.id);
      if (core && core.id === p.id && core.environment) return core.environment;
      const cat = String(p.category || "").toLowerCase().trim();
      if (cat === "gym") return "gym";
      if (cat === "home workout" || cat === "home") return "home";
      const text = `${p.id} ${p.title} ${p.category} ${p.description}`.toLowerCase();
      if (text.includes("home") && !text.includes("gym")) return "home";
      if (text.includes("gym") && !text.includes("home")) return "gym";
      if (text.includes("immortal") || text.includes("hybrid")) return "gym";
      return "both";
    };

    return fullList.filter((p) => {
      const env = resolveEnv(p);
      return env === "both" || env === selectedEnv;
    });
  }, [programs, selectedEnv]);

  const isProgramFree = (entry: ProgramCatalogEntry) =>
    entry.isPremium === false ||
    entry.id === FREE_FOUNDATION_PROGRAM.id ||
    entry.id.startsWith("free_") ||
    entry.routeView === "free-workout";

  const handleOpenProgram = (entry: ProgramCatalogEntry) => {
    const free = isProgramFree(entry);
    if (!free && !isPaidMember) {
      setLockedProgramTitle(entry.title);
      return;
    }
    if (entry.routeView === "free-workout") {
      navigate("free-workout");
      return;
    }
    if (!entry.isCoreFlagship || entry.routeView.startsWith("custom-program:")) {
      safeStorageSet("afh_selected_custom_program_id", entry.id);
      navigate("custom-program");
      return;
    }
    navigate(entry.routeView);
  };

  if (lockedProgramTitle && !isPaidMember) {
    return (
      <PremiumPaywall
        title={`Unlock ${lockedProgramTitle}`}
        subtitle="Upgrade to Elite Premium to enroll in this multi-month challenge, or continue training with any Free program anytime."
        badge="Elite Premium Challenge"
        benefits={[
          "Immortal 90-Day, 180-Day Home & Belly Fat Shred challenges",
          "Women Confidence, Hybrid Warrior 180 & Lifestyle Academy",
          "Full Workout Library & animated exercise form drills",
          "Personalized Daily Plan synced to your schedule",
          "Complete Premium Nutrition Hub & 24/7 AI Coach"
        ]}
        onSubscribe={() => {
          const label = lockedProgramTitle;
          setLockedProgramTitle(null);
          redirectToUpgradePricing(label, navigate);
        }}
        onMaybeLater={() => setLockedProgramTitle(null)}
        secondaryAction={{
          label: "Start Free Foundation Workout",
          onClick: () => {
            setLockedProgramTitle(null);
            navigate("free-workout");
          }
        }}
      />
    );
  }

  return (
    <div
      id="challenges-hub-root"
      className={`${embedded ? "w-full" : "min-h-screen w-full"} bg-transparent text-[var(--fg)] overflow-x-hidden`}
    >
      {!embedded && <GymPageBackdrop tone="obsidian" />}

      <div className={`max-w-3xl mx-auto px-4 ${embedded ? "pt-3 pb-6" : "pt-4 pb-12"} space-y-3`}>
        {/* Clean Mobile App Header */}
        {!embedded && (
          <header className="flex items-center justify-between gap-3 pb-2.5 border-b border-[var(--line)]">
            <div className="min-w-0">
              <h1 className="text-[20px] font-black tracking-tight text-[var(--header-color)] truncate leading-tight">
                Challenges &amp; Programs
              </h1>
              <p className="text-[11px] text-[var(--fg-muted)] truncate">
                {isPaidMember
                  ? "All Free and Elite Premium programs unlocked."
                  : "Browse Free & Premium tracks before you enroll."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("strength")}
              className="px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-[11px] font-bold shrink-0 cursor-pointer shadow-xs"
            >
              Strength Rankings
            </button>
          </header>
        )}

        {/* Large Persistent HOME WORKOUT vs GYM Selector */}
        <div
          role="tablist"
          aria-label="Training environment filter"
          className="grid grid-cols-2 gap-3 pt-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedEnv === "home"}
            onClick={() => handleSelectEnv("home")}
            className={`min-h-[54px] px-4 py-3 rounded-2xl border-2 font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] ${
              selectedEnv === "home"
                ? "bg-[#E10600] border-[#E10600] text-white shadow-lg shadow-[#E10600]/30"
                : "bg-[var(--surface)] dark:bg-[#17171A] border-[var(--line)] dark:border-white/10 text-[var(--fg)] dark:text-neutral-200 hover:border-[#E10600]/60"
            }`}
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Home Workout</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={selectedEnv === "gym"}
            onClick={() => handleSelectEnv("gym")}
            className={`min-h-[54px] px-4 py-3 rounded-2xl border-2 font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] ${
              selectedEnv === "gym"
                ? "bg-[#E10600] border-[#E10600] text-white shadow-lg shadow-[#E10600]/30"
                : "bg-[var(--surface)] dark:bg-[#17171A] border-[var(--line)] dark:border-white/10 text-[var(--fg)] dark:text-neutral-200 hover:border-[#E10600]/60"
            }`}
          >
            <Dumbbell className="w-4 h-4 shrink-0" />
            <span>Gym</span>
          </button>
        </div>

        {/* Free User Info Strip */}
        {!isPaidMember && (
          <div className="rounded-2xl border border-[var(--accent-green)]/35 bg-[var(--surface)] p-3.5 flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <Sparkles className="w-4.5 h-4.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--fg)]">
                  Free &amp; Premium Plans Available
                </p>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  Train free with Foundation, Cardio GPS &amp; Video Library, or upgrade anytime from ₦9,999/month.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => redirectToUpgradePricing("Challenges Hub & Programs", navigate)}
              className="px-3 py-1.5 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-[11px] font-black uppercase tracking-wider shrink-0 cursor-pointer"
            >
              Upgrade
            </button>
          </div>
        )}

        {isPaidMember && !bannerDismissed && (
          <div className="rounded-2xl border border-amber-500/40 bg-[var(--surface)] p-3.5 flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[var(--accent-green)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--fg)]">
                  All Premium Challenges Unlocked
                </p>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  Your membership includes every multi-month program, drill vault, and daily plan.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => {
                setBannerDismissed(true);
                safeStorageSet(bannerStorageKey, "1");
              }}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--fg-muted)] hover:bg-[var(--surface-2)] shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Honest Error Banner with Retry Action */}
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
                <p className="text-[11px] text-[var(--fg-muted)] truncate">
                  {error}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={retry}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Complete Catalog List */}
        {loading && catalogList.length === 0 ? (
          <ChallengeListSkeleton count={4} />
        ) : (
          <section
            role="list"
            aria-label="Challenges and Programs"
            className="space-y-2.5"
          >
            {catalogList.map((program) => {
              const isFree = isProgramFree(program);
              const isUnlocked = isFree || isPaidMember;
              const progress =
                programProgress[program.progressKey] || programProgress[program.id];
              const isEnrolled = Boolean(
                isUnlocked &&
                  progress?.enrolled &&
                  (progress.hasJoined ||
                    progress.enrolledByUser ||
                    (progress.completedWorkoutIds && progress.completedWorkoutIds.length > 0) ||
                    (progress.progressPercent && progress.progressPercent > 0))
              );
              const pct = Math.min(100, Math.max(0, Math.round(progress?.progressPercent || 0)));
              const currentDay = Math.max(1, progress?.currentDay || 1);

              return (
                <button
                  key={program.id}
                  type="button"
                  role="listitem"
                  onClick={() => handleOpenProgram(program)}
                  className={`group w-full min-h-[104px] flex flex-row items-center gap-3 sm:gap-4 rounded-2xl border p-3 sm:p-3.5 text-left transition-all active:scale-[0.99] cursor-pointer afh-card-select-none shadow-xs ${
                    isEnrolled
                      ? "bg-[var(--surface)] border-[#E10600] shadow-sm"
                      : isFree
                        ? "bg-[var(--surface)] border-[var(--accent-green)]/45 hover:border-[var(--accent-green)]"
                        : "bg-[var(--surface)] border-[var(--line)] hover:border-[#E10600]"
                  }`}
                >
                  <div className="relative shrink-0">
                    <ProgramThumbnailImage
                      src={program.thumbnailUrl}
                      alt={program.title}
                      sizeClassName="w-20 h-20 sm:w-24 sm:h-24"
                    />
                    {!isUnlocked && (
                      <div className="absolute inset-0 rounded-2xl bg-black/45 flex items-center justify-center pointer-events-none">
                        <span className="w-8 h-8 rounded-full bg-[#171719]/90 border border-[#D4AF37]/70 text-[#F4D06F] flex items-center justify-center">
                          <Lock className="w-4 h-4" />
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-[var(--fg)] leading-snug line-clamp-2 whitespace-normal break-words group-hover:text-[#E10600] transition-colors">
                      {program.title}
                    </h2>

                    <p className="text-xs text-[var(--fg-muted)] line-clamp-2 whitespace-normal leading-snug mt-0.5">
                      {program.shortDescription || program.description}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] whitespace-nowrap">
                        {program.duration}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] whitespace-nowrap">
                        {program.difficulty}
                      </span>
                      {isFree ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full border bg-emerald-600/12 border-emerald-600/35 text-emerald-700 dark:text-emerald-300 font-black whitespace-nowrap">
                          Free
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-amber-500/12 border-amber-500/40 text-amber-700 dark:text-[#F4D06F] whitespace-nowrap">
                          {!isPaidMember && <Lock className="w-2.5 h-2.5" />}
                          <span>Premium</span>
                        </span>
                      )}
                      {isEnrolled && (
                        <span className="px-2 py-0.5 rounded-md bg-[#E10600]/12 border border-[#E10600]/40 text-[#E10600] font-black whitespace-nowrap">
                          Enrolled · Day {currentDay}
                        </span>
                      )}
                    </div>

                    {isEnrolled && (
                      <div className="mt-2 h-1.5 w-full max-w-[210px] rounded-full bg-[var(--line)] overflow-hidden">
                        <div
                          className="h-full bg-[#E10600] rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="w-8 h-8 rounded-full bg-[var(--surface-2)] border border-[var(--line)] group-hover:border-[#E10600] group-hover:bg-[#E10600]/10 flex items-center justify-center shrink-0 transition-colors">
                    {!isUnlocked ? (
                      <Lock className="w-4 h-4 text-amber-700 dark:text-[#F4D06F]" />
                    ) : (
                      <ChevronRight className="w-5 h-5 text-[#E10600] transition-transform duration-150 group-hover:translate-x-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
