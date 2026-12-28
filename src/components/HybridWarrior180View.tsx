import React, { useEffect, useMemo, useState } from "react";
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
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import {
  ProgramChecklistPanel,
  ProgramStatsPanel,
  ProgramTabBar,
  ProgramTabPanel,
  type ProgramTabId
} from "./ProgramPageTabs";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import { GymPageBackdrop } from "./GymBackgroundStage";
import {
  PROGRAM_UNLOCKED_EVENT,
  getProgramWaitState,
  recordDailyWorkoutCompletionAsync
} from "../utils/programWaitManager";
import { formatProgramStartDate, getProgramDayDateInfo } from "../utils/programDates";
import { getUserTimeZone, msUntilNextMidnight } from "../utils/timezone";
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
  const [activeTab, setActiveTab] = useState<ProgramTabId>("schedule");
  const [unlockTick, setUnlockTick] = useState(0);

  const activeTimeZone = getUserTimeZone(user?.timeZone);
  const waitState = useMemo(() => {
    void unlockTick;
    return getProgramWaitState("hybrid_warrior_180", activeTimeZone);
  }, [activeTimeZone, unlockTick]);
  const isCoolingDown = Boolean(waitState.isWaiting && waitState.completedDay > 0);

  useEffect(() => {
    const refresh = () => setUnlockTick((t) => t + 1);
    const ms = msUntilNextMidnight(Date.now(), activeTimeZone);
    const timer = window.setTimeout(refresh, Math.max(250, ms + 100));
    const interval = isCoolingDown ? window.setInterval(refresh, 1000) : null;
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onUnlockedEvent = () => refresh();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", refresh);
    window.addEventListener(PROGRAM_UNLOCKED_EVENT, onUnlockedEvent);
    return () => {
      window.clearTimeout(timer);
      if (interval !== null) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(PROGRAM_UNLOCKED_EVENT, onUnlockedEvent);
    };
  }, [activeTimeZone, isCoolingDown]);

  const currentUnlockedDay = Math.max(1, Number(progress?.currentDay) || 1);
  const isSelectedDayLocked =
    selectedDay > currentUnlockedDay ||
    (isCoolingDown && selectedDay >= currentUnlockedDay && !(progress?.completedWorkoutIds || []).includes(`hybrid_warrior_180_day_${selectedDay}`));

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
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone("hybrid_warrior_180", selectedDay);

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

    if (isCoolingDown) {
      setActiveTab("schedule");
      return;
    }

    if (scheduleExercises.length > 0) {
      setIsWorkoutExecutionMode(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setActiveTab("schedule");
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
      await recordDailyWorkoutCompletionAsync({
        programId: "hybrid_warrior_180",
        completedDay: selectedDay,
        userEmail: user.email,
        timeZone: activeTimeZone
      });
      setUnlockTick((t) => t + 1);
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

  const isEnrolled = Boolean(progress?.enrolled);
  const enrolledAt = progress?.enrolledAt || null;
  const startDateLabel = isEnrolled ? formatProgramStartDate(enrolledAt, activeTimeZone) : null;
  const selectedDayDate = isEnrolled
    ? getProgramDayDateInfo(enrolledAt, selectedDay, activeTimeZone)
    : null;
  const resolvedProgressPct =
    typeof progress?.progressPercent === "number"
      ? progress.progressPercent
      : Math.round((completedWorkoutIds.length / 180) * 100);

  if (isEnrolled && !isLocked && !showFocusedHybridPlayer && !scheduleLoading) {
    return (
      <div className="relative min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-[var(--background)] text-[var(--fg)] transition-colors">
        <GymPageBackdrop tone="obsidian" />
        <div className="relative z-10 w-full">
          <ProgramTodayStage
            programId="hybrid_warrior_180"
            programName={programMeta?.title || "Hybrid Warrior 180"}
            dayNumber={selectedDay}
            totalDays={180}
            weekdayLabel={selectedDayDate?.weekday || resolvedSchedule?.weekdayLabel}
            dateKey={selectedDayDate?.dateKey || resolvedSchedule?.dateKey}
            exerciseCount={scheduleExercises.length}
            isCompleted={isDayCompleted}
            isLockedCooldown={isCoolingDown}
            completedDay={waitState.completedDay}
            nextDay={waitState.nextDay}
            nextUnlockAt={waitState.nextUnlockAt}
            onUnlocked={() => setUnlockTick((t) => t + 1)}
            isRestDay={dayType === "REST"}
            restNotes={resolvedSchedule?.restNotes || resolvedSchedule?.notes}
            isCardioOnly={dayType === "CARDIO"}
            cardioDistanceKm={5}
            cardioNotes={resolvedSchedule?.cardioPlan?.notes || resolvedSchedule?.notes}
            isCombined={Boolean(resolvedSchedule?.isCombined || dayType === "COMBINED")}
            combinedCardioDone={combinedCardioDone}
            onFinishCardio={markCombinedCardioDone}
            onCompleteSpecialDay={handleCompleteDay}
            onStartWorkout={() => {
              setActiveTab("schedule");
              setIsWorkoutExecutionMode(true);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onChatWithCoach={() => setView("coach")}
            coachDescription="Need round pacing, boxing cues, or conditioning tweaks for today's Hybrid Warrior session? Chat with your AI coach."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full bg-[var(--background)] text-[var(--fg)] transition-colors">
      <GymPageBackdrop tone="obsidian" />

      <div className={`relative z-10 mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 ${showFocusedHybridPlayer ? "max-w-6xl" : "max-w-4xl"}`}>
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
              enrolled={isEnrolled}
              currentDay={currentUnlockedDay}
              progressPercent={resolvedProgressPct}
              onBackToChallenges={() => setView("challenges")}
              onPrimaryCta={handlePrimaryCta}
              primaryCtaLabel={
                isEnrolled
                  ? isCoolingDown
                    ? `Next Workout Unlocks in ${waitState.remainingFormatted}`
                    : `Start Workout • Day ${currentUnlockedDay}`
                  : undefined
              }
              ctaLoading={enrolling}
              ctaError={actionError}
            />

            <ProgramTabBar activeTab={activeTab} onChange={setActiveTab} />

            {isLocked && (
              <div className="rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm font-medium text-[var(--fg)]">
                    {user
                      ? "Hybrid Warrior 180 requires Premium access to unlock daily guided coaching."
                      : "Sign in or upgrade to Premium to unlock all 180 days of Hybrid Warrior."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView(user ? "pricing" : "login")}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
                >
                  {user ? "Unlock Premium" : "Sign In"}
                </button>
              </div>
            )}

            {/* OVERVIEW TAB */}
            {activeTab === "overview" && (
              <ProgramTabPanel panelKey="overview">
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
                      Program Overview
                    </h2>
                    <span className="text-xs font-semibold text-[var(--fg-muted)]">
                      {startDateLabel ? `Started ${startDateLabel}` : "180-day plan"}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
                    {programMeta?.description ||
                      "Six progressive 30-day phases combining boxing fundamentals, compound strength, calisthenics control, and metabolic conditioning."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--line)]">
                    {HYBRID_PHASES.map((ph) => (
                      <div
                        key={ph.phase}
                        className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3"
                      >
                        <p className="text-[11px] font-black uppercase text-[var(--primary)]">
                          Phase {ph.phase} · Days {ph.startDay}–{ph.endDay}
                        </p>
                        <p className="text-xs font-bold text-[var(--fg)] mt-0.5">{ph.focus}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </ProgramTabPanel>
            )}

            {/* STATS TAB */}
            {activeTab === "stats" && (
              <ProgramTabPanel panelKey="stats">
                <ProgramStatsPanel
                  totalSessions={180}
                  completedCount={completedWorkoutIds.length}
                  currentDay={currentUnlockedDay}
                  progressPercent={resolvedProgressPct}
                  enrolled={isEnrolled}
                  enrolledAt={enrolledAt}
                  timeZone={activeTimeZone}
                  isCoolingDown={isCoolingDown}
                  unlockCountdown={waitState.remainingFormatted}
                />
              </ProgramTabPanel>
            )}

            {/* CHECKLIST TAB */}
            {activeTab === "checklist" && (
              <ProgramTabPanel panelKey="checklist">
                <ProgramChecklistPanel
                  enrolled={isEnrolled}
                  enrolledAt={enrolledAt}
                  timeZone={activeTimeZone}
                  items={Array.from(
                    { length: activePhase.endDay - activePhase.startDay + 1 },
                    (_, idx) => {
                      const dayNum = activePhase.startDay + idx;
                      const id = `hybrid_warrior_180_day_${dayNum}`;
                      const completed = completedWorkoutIds.includes(id);
                      const locked =
                        dayNum > currentUnlockedDay ||
                        (isCoolingDown && dayNum >= currentUnlockedDay && !completed);
                      return {
                        id,
                        dayNumber: dayNum,
                        title: locked ? "Locked session" : activePhase.focus,
                        completed,
                        locked
                      };
                    }
                  )}
                  onSelectDay={(item) => {
                    if (item.locked) return;
                    setSelectedDay(item.dayNumber);
                    setActiveTab("schedule");
                  }}
                />
              </ProgramTabPanel>
            )}

            {/* SCHEDULE TAB HEADER (Phases + Day Stepper) */}
            {activeTab === "schedule" && (
              <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[var(--primary)]" />
                    <h2 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
                      6-Phase 180-Day Progression
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-[var(--fg-muted)]">
                    Day {selectedDay} of 180
                    {selectedDayDate ? ` · ${selectedDayDate.fullLabel}` : ""}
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
                            ? "bg-[var(--primary)] border-[var(--primary)] text-white shadow-sm"
                            : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--primary)]/60"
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
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
                  <div className="min-w-0">
                    <div className="text-xs font-black uppercase text-[var(--primary)]">
                      {activePhase.title}
                    </div>
                    <p className="text-xs text-[var(--fg-muted)] truncate">
                      {isSelectedDayLocked ? "Locked until previous day is complete and unlocked" : activePhase.focus}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={selectedDay <= 1}
                      onClick={() => setSelectedDay((d) => Math.max(1, d - 1))}
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] disabled:opacity-40 flex items-center justify-center cursor-pointer text-[var(--fg)]"
                      aria-label="Previous day"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <select
                      value={selectedDay}
                      onChange={(e) => setSelectedDay(Number(e.target.value) || 1)}
                      aria-label="Select training day"
                      className="min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-mono font-black text-[var(--fg)]"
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
                      className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] disabled:opacity-40 flex items-center justify-center cursor-pointer text-[var(--fg)]"
                      aria-label="Next day"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>

                    {!isLocked && !isSelectedDayLocked && scheduleExercises.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsWorkoutExecutionMode(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Workout</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        )}

        {/* Active Day Content (only inside Schedule tab or focused player) */}
        {(showFocusedHybridPlayer || activeTab === "schedule") && (
          <section id="hybrid-warrior-day-content" className="space-y-4">
            {isCoolingDown && !showFocusedHybridPlayer && (
              <ProgramCooldownWaitingScreen
                programId="hybrid_warrior_180"
                programName={programMeta?.title || "Hybrid Warrior 180"}
                completedDay={waitState.completedDay}
                nextUnlockAt={waitState.nextUnlockAt}
                onUnlocked={() => setUnlockTick((t) => t + 1)}
              />
            )}

            {isSelectedDayLocked && !showFocusedHybridPlayer ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 text-center space-y-2">
                <Lock className="w-7 h-7 text-[var(--fg-muted)] mx-auto" />
                <h3 className="text-sm font-black uppercase text-[var(--fg)]">
                  Day {selectedDay} Locked
                </h3>
                <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
                  Complete your current day and wait for the 00:00 local midnight unlock to reveal this workout.
                </p>
              </div>
            ) : scheduleLoading ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-8 text-center text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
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
                isCompleted={isDayCompleted}
                onComplete={handleCompleteDay}
                notes={resolvedSchedule?.cardioPlan?.notes || resolvedSchedule?.notes}
              />
            ) : scheduleExercises.length === 0 ? (
              <UnassignedDayCard
                dayNumber={selectedDay}
                totalDays={180}
                programName="Hybrid Warrior 180"
              />
            ) : showFocusedHybridPlayer ? (
              <div className="space-y-4">
                <SequentialWorkoutPlayer
                  exercises={scheduleExercises}
                  workoutTitle={resolvedSchedule?.title || `Day ${selectedDay} · Hybrid Warrior`}
                  subtitle={activePhase.title}
                  workoutKey={`hw180_${selectedDay}`}
                  programCategory="boxing"
                  programId="hybrid_warrior_180"
                  dayNumber={selectedDay}
                  onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                  backToChallengeLabel="Back to Challenge"
                  phaseLabel={activePhase.title}
                  dayLabel={`Day ${selectedDay} of 180`}
                  workoutFocus={resolvedSchedule?.title || activePhase.focus}
                  nextWorkoutLabel={
                    selectedDay < 180 ? `Day ${selectedDay + 1} of 180 · Hybrid Warrior` : undefined
                  }
                  isWorkoutCompleted={isDayCompleted}
                  completeWorkoutLabel={completing ? "Saving..." : "Complete Day"}
                  onCompleteWorkout={async (meta) => {
                    if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                      return;
                    }
                    await handleCompleteDay();
                    setActiveTab("schedule");
                    setIsWorkoutExecutionMode(false);
                    window.scrollTo({ top: 0, behavior: "auto" });
                  }}
                  onReturnToSummary={() => {
                    setIsWorkoutExecutionMode(false);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              </div>
            ) : (resolvedSchedule?.isCombined || dayType === "COMBINED") ? (
              <div className="space-y-4">
                <CardioDayCard
                  programId="hybrid_warrior_180"
                  programName="Hybrid Warrior 180"
                  dayNumber={selectedDay}
                  totalDays={180}
                  mode="combined"
                  cardioDone={combinedCardioDone}
                  onFinishCardio={markCombinedCardioDone}
                  onStartWorkout={() => {
                    setIsWorkoutExecutionMode(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  startWorkoutLabel="Start Workout"
                />
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    {activePhase.title}
                  </p>
                  <h3 className="text-base font-black text-[var(--fg)]">
                    {resolvedSchedule?.title || `Day ${selectedDay} · Hybrid Warrior`}
                  </h3>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {scheduleExercises.length} {scheduleExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsWorkoutExecutionMode(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isDayCompleted ? "Replay Workout" : "Start Workout"}</span>
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
