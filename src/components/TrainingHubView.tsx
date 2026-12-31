import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronRight,
  Clock,
  Crown,
  Dumbbell,
  Flame,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import {
  FREE_FOUNDATION_PROGRAM,
  getProgramFallbackArtwork,
  type ProgramCatalogEntry,
} from "../constants/programCatalog";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import { safeStorageSet } from "../utils/iosCompat";
import { triggerHaptic } from "../platform/nativeBridge";
import {
  isCatalogEntryFree,
  resolveProgramEnvironment,
  resolveSingleActiveChallenge,
} from "../utils/trainingRecommendationEngine";
import { getProgramWaitState } from "../utils/programWaitManager";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ChallengeListSkeleton } from "./SkeletonLoader";
import ChallengePlanWizardModal from "./ChallengePlanWizardModal";
import PremiumPaywall from "./PremiumPaywall";

export interface TrainingHubViewProps {
  setView?: (view: string) => void;
  embedded?: boolean;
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

  const [showPlanWizard, setShowPlanWizard] = useState(false);
  const [lockedPaywallTitle, setLockedPaywallTitle] = useState<string | null>(null);

  const singleActive = useMemo(
    () =>
      resolveSingleActiveChallenge({
        user,
        programs,
        programProgress,
        activeProgramId,
        isPaidMember,
      }),
    [user, programs, programProgress, activeProgramId, isPaidMember]
  );

  const activeEntry = singleActive.program;
  const isFree = isCatalogEntryFree(activeEntry);
  const isUnlocked = isFree || isPaidMember || isAdmin;
  const pct = Math.min(100, Math.max(0, Math.round(singleActive.progress?.progressPercent || 0)));
  const currentDay = Math.max(1, singleActive.progress?.currentDay || 1);
  const env = resolveProgramEnvironment(activeEntry);
  const envLabel = env === "home" ? "Home" : env === "gym" ? "Gym" : "Home & Gym";
  const waitState = getProgramWaitState(
    activeEntry.progressKey || activeEntry.id,
    user?.timeZone
  );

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

  const handleStartActivePlan = async () => {
    if (!isUnlocked) {
      setLockedPaywallTitle(activeEntry.title);
      return;
    }
    const progressKey = activeEntry.progressKey || activeEntry.id;
    await setActiveTrainingProgram(progressKey, {
      programId: progressKey,
      programTitle: activeEntry.title,
      category: activeEntry.category,
      imageUrl: activeEntry.thumbnailUrl || activeEntry.heroImageUrl,
      viewName: activeEntry.routeView.startsWith("custom-program:")
        ? "custom-program"
        : activeEntry.routeView,
      totalWorkouts: activeEntry.totalDays || 30,
    });
    navigateToProgramRoute(activeEntry);
  };

  if (lockedPaywallTitle && !isPaidMember) {
    return (
      <PremiumPaywall
        title={`Unlock ${lockedPaywallTitle}`}
        subtitle="Upgrade to Premium to start this structured challenge, or train with the Safe Beginner Plan for free."
        badge="Premium Access"
        benefits={[
          "Full access to your matched 90-day & 180-day plan",
          "Progressive daily workouts matched to your home or gym setup",
          "Nutrition Hub with local meals & targets",
          "24/7 AI Coach guidance",
        ]}
        onSubscribe={() => {
          const label = lockedPaywallTitle;
          setLockedPaywallTitle(null);
          redirectToUpgradePricing(label, navigate);
        }}
        onMaybeLater={() => setLockedPaywallTitle(null)}
        secondaryAction={{
          label: "Start Safe Beginner Plan (Free)",
          onClick: () => {
            setLockedPaywallTitle(null);
            navigate("free-workout");
          },
        }}
      />
    );
  }

  return (
    <div
      className={
        embedded
          ? "w-full max-w-2xl mx-auto px-4 py-4 space-y-4"
          : "min-h-screen w-full max-w-2xl mx-auto px-4 py-5 pb-28 space-y-4"
      }
    >
      {!embedded && <GymPageBackdrop tone="adaptive" />}

      {error && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <p className="text-xs font-semibold text-[var(--fg)] truncate">
              Could not refresh plan details.
            </p>
          </div>
          <button
            type="button"
            onClick={retry}
            className="min-h-[36px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {loading && programs.length === 0 ? (
        <ChallengeListSkeleton />
      ) : (
        <>
          {/* Header */}
          <div className="space-y-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-[var(--primary)] flex items-center gap-1.5">
              {singleActive.isSafeBeginnerFallback ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {singleActive.isSafeBeginnerFallback
                  ? "Safe Beginner Plan"
                  : "Your Matched Plan"}
              </span>
            </p>
            <h1 className="text-xl font-black tracking-tight text-[var(--fg)]">
              {activeEntry.title}
            </h1>
          </div>

          {/* Single Matched Challenge Card */}
          <article className="rounded-3xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden shadow-sm">
            <div className="relative w-full aspect-[16/9] bg-[var(--surface-2)] overflow-hidden">
              <ProgramThumbnailImage
                src={activeEntry.heroImageUrl || activeEntry.thumbnailUrl}
                fallbackSrc={activeEntry.heroImageDeleted ? "" : getProgramFallbackArtwork(activeEntry, "hero")}
                alt={activeEntry.title}
                sizeClassName="w-full h-full"
              />
              {!isUnlocked && (
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/80 text-white text-[11px] font-bold">
                  <Crown className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>Premium</span>
                </span>
              )}
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--fg-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Dumbbell className="w-3.5 h-3.5 text-[var(--primary)]" />
                  {envLabel}
                </span>
                <span>·</span>
                <span>{activeEntry.duration}</span>
                {singleActive.progress && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-[var(--fg)]">
                      <Flame className="w-3.5 h-3.5 text-[var(--primary)]" />
                      Day {currentDay}
                    </span>
                  </>
                )}
              </div>

              {/* Why this fits you */}
              <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-1">
                <p className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
                  Why this fits you
                </p>
                <p className="text-sm font-semibold text-[var(--fg)] leading-relaxed">
                  {singleActive.whyThisFitsYou}
                </p>
              </div>

              {/* Progress bar when already started */}
              {singleActive.progress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[var(--fg-muted)]">Plan progress</span>
                    <span className="text-[var(--fg)] tabular-nums">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Cooldown notice when today is already done */}
              {waitState.isWaiting ? (
                <div className="rounded-2xl bg-[var(--success)]/10 border border-[var(--success)]/30 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Clock className="w-4 h-4 text-[var(--success)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[var(--fg)]">
                        Today&apos;s workout done
                      </p>
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        Next session unlocks in {waitState.remainingFormatted}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleStartActivePlan()}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] shrink-0 cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartActivePlan()}
                  className="w-full min-h-[50px] rounded-2xl bg-[var(--primary)] hover:opacity-95 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] transition"
                >
                  {isUnlocked ? (
                    <Play className="w-4 h-4 fill-current" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {!isUnlocked
                      ? "Unlock & Start Plan"
                      : singleActive.progress
                        ? `Start Day ${currentDay}`
                        : "Start Plan"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {/* Free fallback quick option when matched plan is locked */}
              {!isUnlocked && (
                <button
                  type="button"
                  onClick={() => navigateToProgramRoute(FREE_FOUNDATION_PROGRAM)}
                  className="w-full min-h-[42px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
                >
                  Or start the Safe Beginner Plan (Free)
                </button>
              )}
            </div>
          </article>

          {/* Secondary actions: Change my plan + Profile history + AI Coach */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setShowPlanWizard(true)}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--fg)]">Change my plan</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Re-answer the 8 quick questions · keeps all progress
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--primary)] shrink-0" />
            </button>

            {singleActive.otherJoinedCount > 0 && (
              <button
                type="button"
                onClick={() => navigate("profile")}
                className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--fg)]">
                    Saved plans &amp; purchases ({singleActive.otherJoinedCount})
                  </p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Switch saved challenges or view PDFs in Profile
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate("coach")}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
                <span className="text-sm font-bold text-[var(--fg)]">Ask AI Coach</span>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
            </button>
          </div>
        </>
      )}

      <ChallengePlanWizardModal
        open={showPlanWizard}
        mode="change"
        onClose={() => setShowPlanWizard(false)}
      />
    </div>
  );
}
