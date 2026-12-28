import React, { useMemo, useState } from "react";
import { Play, ShieldCheck, Sparkles } from "lucide-react";
import { useApp, isEmailAdmin } from "../../context/AppContext";
import { useProgramCatalog } from "../../hooks/useProgramCatalog";
import { getProgramFallbackArtwork } from "../../constants/programCatalog";
import { hasPaidAccess } from "../../utils/accessControl";
import { resolveSingleActiveChallenge } from "../../utils/trainingRecommendationEngine";
import { safeStorageSet } from "../../utils/iosCompat";
import ProgramThumbnailImage from "../ProgramThumbnailImage";
import ChallengePlanWizardModal from "../ChallengePlanWizardModal";

interface HomeMatchedPlanCardProps {
  setView: (view: string) => void;
}

export default function HomeMatchedPlanCard({ setView }: HomeMatchedPlanCardProps) {
  const { user, programProgress, activeProgramId, setActiveTrainingProgram } = useApp();
  const { programs } = useProgramCatalog(false);
  const [showPlanWizard, setShowPlanWizard] = useState(false);

  const isPaidMember = hasPaidAccess(user);
  const isAdmin = Boolean(user && (user.role === "admin" || (user.email && isEmailAdmin(user.email))));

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

  const entry = singleActive.program;
  const pct = Math.min(100, Math.max(0, Math.round(singleActive.progress?.progressPercent || 0)));
  const currentDay = Math.max(1, singleActive.progress?.currentDay || 1);

  const handleOpen = async () => {
    const unlocked = entry.isPremium === false || entry.id === "free_foundation_workout" || isPaidMember || isAdmin;
    if (!unlocked) {
      setView("training-hub");
      return;
    }
    const progressKey = entry.progressKey || entry.id;
    await setActiveTrainingProgram(progressKey, {
      programId: progressKey,
      programTitle: entry.title,
      category: entry.category,
      imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
      viewName: entry.routeView.startsWith("custom-program:") ? "custom-program" : entry.routeView,
      totalWorkouts: entry.totalDays || 30,
    });
    if (entry.routeView === "free-workout") {
      setView("free-workout");
      return;
    }
    if (!entry.isCoreFlagship || entry.routeView.startsWith("custom-program:")) {
      safeStorageSet("afh_selected_custom_program_id", entry.id);
      setView("custom-program");
      return;
    }
    setView(entry.routeView);
  };

  return (
    <div className="max-w-2xl mx-auto w-full px-3 sm:px-4 pt-3">
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[var(--primary)]">
            {singleActive.isSafeBeginnerFallback ? (
              <ShieldCheck className="w-3.5 h-3.5" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {singleActive.isSafeBeginnerFallback ? "Safe Beginner Plan" : "Your Plan"}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowPlanWizard(true)}
            className="text-xs font-bold text-[var(--primary)] hover:underline cursor-pointer"
          >
            Change my plan
          </button>
        </div>

        <div className="flex items-center gap-3">
          <ProgramThumbnailImage
            src={entry.thumbnailUrl}
            fallbackSrc={getProgramFallbackArtwork(entry, "thumbnail")}
            alt={entry.title}
            sizeClassName="w-14 h-14"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] truncate">
              {entry.title}
            </h2>
            <p className="text-xs text-[var(--fg-muted)] mt-0.5 line-clamp-2">
              <span className="font-semibold text-[var(--fg)]">Why this fits you: </span>
              {singleActive.whyThisFitsYou}
            </p>
          </div>
        </div>

        {singleActive.progress && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-[var(--fg-muted)]">
              <span>Day {currentDay}</span>
              <span className="tabular-nums">{pct}% done</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleOpen()}
          className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] hover:opacity-95 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>{singleActive.progress ? `Start Workout · Day ${currentDay}` : "Start Plan"}</span>
        </button>
      </section>

      <ChallengePlanWizardModal
        open={showPlanWizard}
        mode="change"
        onClose={() => setShowPlanWizard(false)}
      />
    </div>
  );
}
