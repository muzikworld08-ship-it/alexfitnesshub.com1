import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Lock,
  Play,
  Shield,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useApp, checkIsUserPremium } from "../context/AppContext";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";
import { GymPageBackdrop } from "./GymBackgroundStage";
import type { SequentialWorkoutExercise } from "../utils/sequentialWorkoutPlayer";

interface HybridPhaseMeta {
  phase: number;
  title: string;
  startDay: number;
  endDay: number;
  focus: string;
}

const HYBRID_PHASES: HybridPhaseMeta[] = [
  { phase: 1, title: "Phase 1 · Stance, Footwork & Base", startDay: 1, endDay: 30, focus: "Boxing Fundamentals + Joint Conditioning" },
  { phase: 2, title: "Phase 2 · Heavy Power & Guard Endurance", startDay: 31, endDay: 60, focus: "Compound Strength + Combat Rounds" },
  { phase: 3, title: "Phase 3 · Hybrid Calisthenics Engine", startDay: 61, endDay: 90, focus: "Bodyweight Control + Rotational Core" },
  { phase: 4, title: "Phase 4 · High-Tempo Strike Conditioning", startDay: 91, endDay: 120, focus: "Metabolic Circuits + Bag Intervals" },
  { phase: 5, title: "Phase 5 · Championship Volume", startDay: 121, endDay: 150, focus: "Hybrid Strength + Anaerobic Threshold" },
  { phase: 6, title: "Phase 6 · Hybrid Warrior Peak", startDay: 151, endDay: 180, focus: "180-Day Complete Fighter Standard" },
];

export default function HybridWarrior180View() {
  const {
    user,
    setView,
    programProgress,
    enrollProgram,
    markProgramWorkoutComplete,
  } = useApp();
  const { programs } = useProgramCatalog(false);

  const programMeta = useMemo(
    () =>
      programs.find(
        (p) => p.id === "hybrid_warrior_180" || p.programId === "hybrid_warrior_180"
      ),
    [programs]
  );

  const progress =
    programProgress?.hybrid_warrior_180 ||
    programProgress?.["hybrid-warrior-180"];
  const isPremiumUser = checkIsUserPremium(user);
  const isLocked = Boolean((programMeta?.isPremium ?? true) && !isPremiumUser);

  const [selectedDay, setSelectedDay] = useState<number>(() =>
    Math.min(180, Math.max(1, Number(progress?.currentDay) || 1))
  );
  const [enrolling, setEnrolling] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState(false);

  const activePhase = useMemo(
    () =>
      HYBRID_PHASES.find(
        (ph) => selectedDay >= ph.startDay && selectedDay <= ph.endDay
      ) || HYBRID_PHASES[0],
    [selectedDay]
  );

  const {
    resolvedSchedule,
    scheduleLoading,
    recordCompletedExercise,
  } = useUniversalProgramSchedule({
    programId: "hybrid_warrior_180",
    dayNumber: selectedDay,
  });

  const completedWorkoutIds = progress?.completedWorkoutIds || [];
  const dayWorkoutId = `hybrid_warrior_180_day_${selectedDay}`;
  const isDayCompleted = completedWorkoutIds.includes(dayWorkoutId);

  const scheduleExercises: SequentialWorkoutExercise[] = useMemo(() => {
    const raw = Array.isArray(resolvedSchedule?.exercises)
      ? resolvedSchedule.exercises
      : [];
    return raw.map((ex: any, idx: number) => ({
      id: String(ex.id || `${dayWorkoutId}_ex_${idx}`),
      name: String(ex.exerciseName || ex.name || `Drill ${idx + 1}`),
      exerciseName: String(ex.exerciseName || ex.name || `Drill ${idx + 1}`),
      mediaUrl: ex.gifUrl || ex.mediaUrl || ex.imageUrl || "",
      gifUrl: ex.gifUrl || ex.imageUrl || "",
      muscleGroups: Array.isArray(ex.muscleGroups)
        ? ex.muscleGroups
        : Array.isArray(ex.muscleGroup)
        ? ex.muscleGroup
        : undefined,
      sets: ex.sets ?? 3,
      reps: ex.reps || "3 x 3 min / 10-12 reps",
      rest: ex.restTime || ex.rest || (ex.restSeconds ? `${ex.restSeconds}s` : undefined),
      restSeconds: typeof ex.restSeconds === "number" ? ex.restSeconds : undefined,
      restTime: ex.restTime,
      instructions: ex.instructions,
      formInstructions: ex.formInstructions,
      difficulty: ex.difficulty || "Intermediate",
      equipment: ex.equipment,
      sectionLabel: activePhase.title,
    }));
  }, [resolvedSchedule, dayWorkoutId, activePhase.title]);

  const handlePrimaryCta = async () => {
    setActionError(null);
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      setView("pricing");
      return;
    }

    if (!progress?.enrolled) {
      setEnrolling(true);
      try {
        await enrollProgram("hybrid_warrior_180", {
          programId: "hybrid_warrior_180",
          programTitle: programMeta?.title || "Hybrid Warrior 180",
          category: "Boxing & Hybrid Strength",
          imageUrl:
            programMeta?.thumbnailUrl ||
            "/assets/programs/hybrid-warrior-180.jpg",
          viewName: "hybrid-warrior-180",
          totalWorkouts: 180,
          currentDay: 1,
        });
      } catch (err: any) {
        setActionError(err?.message || "Could not enroll right now. Please try again.");
      } finally {
        setEnrolling(false);
      }
      return;
    }

    if (scheduleExercises.length > 0) {
      setIsWorkoutExecutionMode(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      const el = document.getElementById("hybrid-warrior-day-content");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleCompleteDay = async () => {
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      setView("pricing");
      return;
    }
    setCompleting(true);
    setActionError(null);
    try {
      for (const ex of scheduleExercises) {
        if (ex.id) {
          await recordCompletedExercise({
            id: ex.id,
            name: ex.name,
            dayNumber: selectedDay,
          }).catch(() => {});
        }
      }
      await markProgramWorkoutComplete(
        "hybrid_warrior_180",
        dayWorkoutId,
        resolvedSchedule?.title || `Hybrid Warrior Day ${selectedDay}`,
        Math.min(180, selectedDay + 1),
        Math.ceil(selectedDay / 7)
      );
    } catch (err: any) {
      setActionError(err?.message || "Unable to record completion.");
    } finally {
      setCompleting(false);
    }
  };

  const dayType = resolvedSchedule?.activityType || "WORKOUT";
  const showFocusedHybridPlayer =
    isWorkoutExecutionMode &&
    !isLocked &&
    !scheduleLoading &&
    dayType !== "REST" &&
    dayType !== "CARDIO" &&
    scheduleExercises.length > 0;

  return (
    <div className="relative min-h-screen w-full bg-[var(--background)] dark:bg-[#08080A] text-[var(--text)] dark:text-white transition-colors">
      <GymPageBackdrop tone="obsidian" />

      <div className={`relative z-10 mx-auto px-2 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-5 sm:space-y-6 ${showFocusedHybridPlayer ? "max-w-6xl" : "max-w-5xl"}`}>
        {!showFocusedHybridPlayer && (
          <>
        <ProgramHeroBanner
          title={programMeta?.title || "Hybrid Warrior 180"}
          shortDescription={
            programMeta?.shortDescription ||
            "180-day 6-phase boxing, strength, calisthenics, and conditioning transformation."
          }
          heroImageUrl={
            programMeta?.heroImageUrl ||
            "/assets/programs/hybrid-warrior-180.jpg"
          }
          fallbackImageUrl="/assets/programs/hybrid-warrior-180.jpg"
          duration={programMeta?.duration || "180 Days"}
          difficulty={programMeta?.difficulty || "Intermediate–Advanced"}
          isPremium={programMeta?.isPremium ?? true}
          enrolled={Boolean(progress?.enrolled)}
          currentDay={progress?.currentDay || selectedDay}
          progressPercent={progress?.progressPercent || 0}
          onBackToChallenges={() => setView("challenges")}
          onPrimaryCta={handlePrimaryCta}
          primaryCtaLabel={progress?.enrolled ? `Start Workout • Day ${selectedDay}` : undefined}
          ctaLoading={enrolling}
          ctaError={actionError}
        />

        {isLocked && (
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-medium text-[#171717] dark:text-neutral-200">
                {user
                  ? "Hybrid Warrior 180 requires Premium access to unlock daily guided coaching."
                  : "Sign in or upgrade to Premium to unlock all 180 days of Hybrid Warrior."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView(user ? "pricing" : "login")}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
            >
              {user ? "Unlock Premium" : "Sign In"}
            </button>
          </div>
        )}

        {/* 6-Phase Selector */}
        <section className="rounded-3xl bg-[var(--surface)] dark:bg-[#191919] border border-[var(--border)] dark:border-[#2A2A2A] text-[var(--text)] dark:text-white p-3.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#E10600]" />
              <h2 className="text-sm font-black uppercase tracking-wider">
                6-Phase 180-Day Progression
              </h2>
            </div>
            <span className="text-xs font-mono font-bold text-[#BDBDBD]">
              Day {selectedDay} of 180
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {HYBRID_PHASES.map((ph) => {
              const active = activePhase.phase === ph.phase;
              return (
                <button
                  key={ph.phase}
                  type="button"
                  onClick={() => setSelectedDay(ph.startDay)}
                  className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? "bg-[#E10600] border-[#E10600] text-white shadow-sm"
                      : "bg-[var(--surface)] dark:bg-[#151515] border-[var(--border)] dark:border-[#2A2A2A] text-[var(--text)] dark:text-white hover:border-[#E10600]/60"
                  }`}
                >
                  <div className="text-[10px] font-black uppercase tracking-wider opacity-85">
                    Phase {ph.phase}
                  </div>
                  <div className="text-xs font-bold truncate">
                    Days {ph.startDay}–{ph.endDay}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Day Stepper inside Active Phase */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border)] dark:border-[#2A2A2A]">
            <div className="min-w-0">
              <div className="text-xs font-black uppercase text-[#E10600]">
                {activePhase.title}
              </div>
              <p className="text-xs text-[#BDBDBD] truncate">
                {activePhase.focus}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={selectedDay <= 1}
                onClick={() => setSelectedDay((d) => Math.max(1, d - 1))}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface)] dark:bg-[#151515] border border-[var(--border)] dark:border-[#2A2A2A] disabled:opacity-40 flex items-center justify-center cursor-pointer text-[var(--text)] dark:text-white"
                aria-label="Previous day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <select
                value={selectedDay}
                onChange={(e) => setSelectedDay(Number(e.target.value) || 1)}
                aria-label="Select training day"
                className="min-h-[42px] px-3 rounded-xl bg-[var(--surface)] dark:bg-[#151515] border border-[var(--border)] dark:border-[#2A2A2A] text-xs font-mono font-black text-[var(--text)] dark:text-white"
              >
                {Array.from(
                  { length: activePhase.endDay - activePhase.startDay + 1 },
                  (_, idx) => activePhase.startDay + idx
                ).map((dayNum) => (
                  <option key={dayNum} value={dayNum}>
                    Day {dayNum}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={selectedDay >= 180}
                onClick={() => setSelectedDay((d) => Math.min(180, d + 1))}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface)] dark:bg-[#151515] border border-[var(--border)] dark:border-[#2A2A2A] disabled:opacity-40 flex items-center justify-center cursor-pointer text-[var(--text)] dark:text-white"
                aria-label="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {!isLocked && scheduleExercises.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsWorkoutExecutionMode(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Workout</span>
                </button>
              )}
            </div>
          </div>
        </section>
          </>
        )}

        {/* Active Day Content */}
        <section id="hybrid-warrior-day-content" className="space-y-4">
          {scheduleLoading ? (
            <div className="rounded-3xl bg-[var(--surface)] dark:bg-[#191919] border border-[var(--border)] dark:border-[#2A2A2A] p-8 text-center text-xs font-bold uppercase tracking-wider text-[#BDBDBD]">
              Syncing Day {selectedDay} Schedule...
            </div>
          ) : dayType === "REST" ? (
            <RestDayCard
              programId="hybrid_warrior_180"
              dayNumber={selectedDay}
              totalDays={180}
              programName="Hybrid Warrior 180"
              notes={resolvedSchedule?.restNotes || resolvedSchedule?.notes}
            />
          ) : dayType === "CARDIO" ? (
            <CardioDayCard
              programId="hybrid_warrior_180"
              programName="Hybrid Warrior 180"
              dayNumber={selectedDay}
              totalDays={180}
              notes={resolvedSchedule?.cardioPlan?.notes || resolvedSchedule?.notes}
            />
          ) : scheduleExercises.length === 0 ? (
            <UnassignedDayCard
              dayNumber={selectedDay}
              totalDays={180}
              programName="Hybrid Warrior 180"
            />
          ) : (
            <div className="space-y-4">
              <SequentialWorkoutPlayer
                exercises={scheduleExercises}
                workoutTitle={resolvedSchedule?.title || `Day ${selectedDay} · Hybrid Warrior`}
                subtitle={activePhase.title}
                workoutKey={`hw180_${selectedDay}`}
                programCategory="boxing"
                programId="hybrid_warrior_180"
                dayNumber={selectedDay}
                onBackToChallenge={showFocusedHybridPlayer ? () => setIsWorkoutExecutionMode(false) : undefined}
                backToChallengeLabel="Back to Challenge"
                phaseLabel={activePhase.title}
                dayLabel={`Day ${selectedDay} of 180`}
                workoutFocus={resolvedSchedule?.title || activePhase.focus}
                isWorkoutCompleted={isDayCompleted}
                completeWorkoutLabel={completing ? "Saving..." : "Complete Day"}
                onCompleteWorkout={() => {
                  setIsWorkoutExecutionMode(false);
                  handleCompleteDay();
                }}
                onReturnToSummary={() => {
                  setIsWorkoutExecutionMode(false);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />

              {!showFocusedHybridPlayer && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleCompleteDay}
                  className={`min-h-[48px] px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer ${
                    isDayCompleted
                      ? "bg-[#22C55E] text-white"
                      : "bg-[#E10600] hover:bg-[#c50500] text-white"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isDayCompleted
                      ? `Day ${selectedDay} Completed`
                      : completing
                      ? "Recording Progress..."
                      : `Complete Day ${selectedDay}`}
                  </span>
                </button>
              </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
