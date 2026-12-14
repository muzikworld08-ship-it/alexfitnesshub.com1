import React from "react";
import { AlertCircle, ChevronRight, RefreshCw } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import type { ProgramCatalogEntry } from "../constants/programCatalog";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import { ChallengeListSkeleton } from "./SkeletonLoader";
import { safeStorageSet } from "../utils/iosCompat";

export interface ChallengesHubViewProps {
  setView?: (view: string) => void;
}

export default function ChallengesHubView({ setView: propSetView }: ChallengesHubViewProps) {
  const { programProgress, setView: contextSetView } = useApp();
  const navigate = propSetView || contextSetView;
  const { programs: allPrograms, loading, error, retry } = useProgramCatalog(false);
  const programs = React.useMemo(
    () => allPrograms.filter((p) => p.catalogGroup !== "academy"),
    [allPrograms]
  );

  const handleOpenProgram = (entry: ProgramCatalogEntry) => {
    if (!entry.isCoreFlagship || entry.routeView.startsWith("custom-program:")) {
      safeStorageSet("afh_selected_custom_program_id", entry.id);
      navigate("custom-program");
      return;
    }
    navigate(entry.routeView);
  };

  return (
    <div
      id="challenges-hub-root"
      className="min-h-screen w-full bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white transition-colors"
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-10 space-y-5">
        {/* Minimal Branded Hub Header */}
        <header className="space-y-1.5 border-b border-black/10 dark:border-[#1E1E1E] pb-4">
          <div className="text-[11px] font-black uppercase tracking-[0.22em] text-[#E10600]">
            ALEXFITNESSHUB
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#171717] dark:text-white leading-none">
            CHALLENGES &amp; PROGRAMS
          </h1>
          <p className="text-xs sm:text-sm text-[#666666] dark:text-[#A3A3A3] font-medium">
            Choose your program. Follow your plan. Track your progress.
          </p>
        </header>

        {/* Honest Error Banner with Retry Action */}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#E10600]/40 bg-red-50 dark:bg-[#190C0C] p-4 flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 text-[#E10600] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#171717] dark:text-white">
                  Unable to sync latest program updates
                </p>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate">
                  {error}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={retry}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Skeleton or Horizontal Program List */}
        {loading && programs.length === 0 ? (
          <ChallengeListSkeleton count={5} />
        ) : programs.length === 0 ? (
          <div className="rounded-2xl border border-[#E5E5E5] dark:border-[#242424] bg-white dark:bg-[#141414] p-8 text-center space-y-2">
            <p className="text-sm font-bold uppercase text-[#171717] dark:text-white">
              No challenges available right now
            </p>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3]">
              Check back shortly or tap retry to refresh programs.
            </p>
            <button
              type="button"
              onClick={retry}
              className="min-h-[44px] mt-2 px-5 py-2.5 rounded-xl bg-[#E10600] text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Refresh Catalog
            </button>
          </div>
        ) : (
          <div className="space-y-3" role="list" aria-label="Training Challenges and Programs">
            {programs.map((program) => {
              const progress =
                programProgress[program.progressKey] || programProgress[program.id];
              const isEnrolled = Boolean(
                progress?.enrolled &&
                  (progress.hasJoined ||
                    progress.enrolledByUser ||
                    (progress.completedWorkoutIds && progress.completedWorkoutIds.length > 0) ||
                    (progress.progressPercent && progress.progressPercent > 0))
              );
              const pct = Math.min(100, Math.max(0, Math.round(progress?.progressPercent || 0)));

              return (
                <button
                  key={program.id}
                  type="button"
                  role="listitem"
                  onClick={() => handleOpenProgram(program)}
                  className={`group w-full min-h-[100px] flex flex-row items-center gap-3.5 sm:gap-4 rounded-2xl border p-3.5 sm:p-4 text-left transition-all active:scale-[0.99] cursor-pointer ${
                    isEnrolled
                      ? "bg-white dark:bg-[#161213] border-[#E10600]/65 shadow-[0_4px_18px_rgba(225,6,0,0.08)] dark:shadow-[0_6px_22px_rgba(225,6,0,0.14)]"
                      : "bg-white dark:bg-[#141414] border-[#E5E5E5] dark:border-[#242424] hover:border-[#E10600]/60 dark:hover:border-[#E10600]/60 hover:bg-[#FAFAFA] dark:hover:bg-[#191919]"
                  }`}
                >
                  {/* LEFT: 1:1 Rounded Square Thumbnail */}
                  <ProgramThumbnailImage
                    src={program.thumbnailUrl}
                    alt={program.title}
                    sizeClassName="w-[76px] h-[76px] sm:w-[88px] sm:h-[88px]"
                  />

                  {/* CENTER: Title, Short Description, Clean Unboxed Metadata */}
                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-[#171717] dark:text-white truncate group-hover:text-[#E10600] transition-colors">
                      {program.title}
                    </h2>

                    <p className="text-xs text-[#666666] dark:text-[#A3A3A3] line-clamp-2 leading-snug mt-0.5">
                      {program.shortDescription}
                    </p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold text-[#555555] dark:text-[#BDBDBD]">
                      <span>{program.duration}</span>
                      <span aria-hidden="true" className="text-[#E10600]">•</span>
                      <span>{program.difficulty}</span>
                      <span aria-hidden="true" className="text-[#E10600]">•</span>
                      <span
                        className={
                          program.isPremium
                            ? "text-[#9A7B1C] dark:text-[#D4AF37]"
                            : "text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        {program.isPremium ? "Premium" : "Free"}
                      </span>
                      {isEnrolled && (
                        <>
                          <span aria-hidden="true" className="text-[#E10600]">•</span>
                          <span className="text-[#E10600] font-bold">
                            Enrolled · Day {Math.max(1, progress?.currentDay || 1)}
                          </span>
                        </>
                      )}
                    </div>

                    {isEnrolled && (
                      <div className="mt-1.5 h-1 w-full max-w-[180px] rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#E10600] rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* RIGHT: Action Chevron */}
                  <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0">
                    <ChevronRight
                      className={`w-5 h-5 transition-transform duration-150 group-hover:translate-x-0.5 ${
                        isEnrolled
                          ? "text-[#E10600]"
                          : "text-[#888888] dark:text-[#737373] group-hover:text-[#E10600]"
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
