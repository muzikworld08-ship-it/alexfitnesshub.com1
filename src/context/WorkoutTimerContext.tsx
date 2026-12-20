import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { safeStorageGet, safeStorageRemove, safeStorageSet } from "../utils/iosCompat";
import {
  GlobalTimerSettings,
  GuidedTimerPhase,
  TrainingCategoryId,
  UniversalTimerExercise,
  UniversalTimerSessionState,
} from "../types/timer";
import {
  loadCachedGlobalTimerSettings,
  normalizeCategoryId,
  recordGuidedWorkoutSession,
  resolveExerciseRestSeconds,
  subscribeTimerSettings,
} from "../services/timerSettingsService";
import { triggerHaptic } from "../platform/nativeBridge";
import { getVerifiedFirebaseUid } from "../lib/firebase";

export type TimerPhase = "idle" | "prep" | "work" | "rest" | "completed";

export interface ActiveExerciseInfo {
  id?: string;
  name: string;
  targetSets?: number;
  currentSet?: number;
  repsOrTime?: string;
  weight?: number;
  restDuration?: number;
}

export interface WorkoutTimerState {
  isActive: boolean;
  workoutTitle: string;
  exercises: ActiveExerciseInfo[];
  currentExerciseIndex: number;
  currentExercise: ActiveExerciseInfo | null;
  currentSet: number;
  totalSets: number;
  phase: TimerPhase;
  secondsRemaining: number;
  totalPhaseDuration: number;
  elapsedWorkoutSeconds: number;
  isPaused: boolean;
  isMinimized: boolean;
  soundEnabled: boolean;
  voiceEnabled: boolean;
}

export interface StartGuidedWorkoutOptions {
  title: string;
  category?: TrainingCategoryId | string;
  programId?: string;
  dayNumber?: number;
  exercises: UniversalTimerExercise[];
  startIndex?: number;
  workMode?: "stopwatch" | "countdown";
  skipPrep?: boolean;
}

export interface WorkoutTimerContextType extends WorkoutTimerState {
  startWorkout: (options: {
    title: string;
    exercises?: (string | { name: string; sets?: number; restDuration?: number })[];
    restDuration?: number;
  }) => void;
  startQuickRest: (seconds?: number, exerciseName?: string, setNumber?: number, totalSets?: number) => void;
  startActiveSet: (exerciseName?: string, setNumber?: number, totalSets?: number) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  togglePause: () => void;
  addSeconds: (seconds: number) => void;
  setRestDuration: (seconds: number) => void;
  skipRest: () => void;
  nextExercise: () => void;
  prevExercise: () => void;
  stopWorkout: () => void;
  toggleMinimize: () => void;
  setMinimized: (minimized: boolean) => void;
  toggleSound: () => void;
  toggleVoice: () => void;

  // Universal Guided Timer & Category Rest Engine
  globalTimerSettings: GlobalTimerSettings;
  guidedSession: UniversalTimerSessionState | null;
  guidedSecondsRemaining: number;
  guidedPhaseDuration: number;
  guidedElapsedSeconds: number;
  startGuidedWorkout: (options: StartGuidedWorkoutOptions) => void;
  completeGuidedSet: () => void;
  pauseGuidedSession: () => void;
  resumeGuidedSession: () => void;
  toggleGuidedPause: () => void;
  skipGuidedRest: () => void;
  addGuidedRestSeconds: (delta: number) => void;
  nextGuidedExercise: () => void;
  prevGuidedExercise: () => void;
  stopGuidedSession: (saveIfWorked?: boolean) => void;
  setGuidedMinimized: (minimized: boolean) => void;
  setGuidedFullscreen: (fullscreen: boolean) => void;
}

const GLOBAL_WORKOUT_TIMER_CONTEXT_KEY = "__AFH_WORKOUT_TIMER_CONTEXT__";
const GUIDED_STORAGE_KEY = "afh_universal_workout_timer_v1";
const LEGACY_GUIDED_STORAGE_KEY = "afh_guided_timer_session_v1";

const WorkoutTimerContext: React.Context<WorkoutTimerContextType | undefined> =
  (globalThis as any)[GLOBAL_WORKOUT_TIMER_CONTEXT_KEY] ||
  ((globalThis as any)[GLOBAL_WORKOUT_TIMER_CONTEXT_KEY] = createContext<WorkoutTimerContextType | undefined>(undefined));

const playBeep = (frequency: number, durationMs: number, type: OscillatorType = "sine") => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);

    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, durationMs + 100);
  } catch {
    // Audio might be blocked prior to user gesture
  }
};

const playChimeTone = () => {
  playBeep(659.25, 160, "sine");
  setTimeout(() => {
    playBeep(880.0, 320, "triangle");
  }, 110);
};

const playCompleteFanfare = () => {
  playBeep(523.25, 140, "triangle");
  setTimeout(() => playBeep(659.25, 140, "triangle"), 130);
  setTimeout(() => playBeep(783.99, 280, "triangle"), 260);
};

const playTickTone = () => {
  playBeep(440, 65, "sine");
};

function restoreGuidedSession(): UniversalTimerSessionState | null {
  try {
    const raw =
      safeStorageGet(GUIDED_STORAGE_KEY) || safeStorageGet(LEGACY_GUIDED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UniversalTimerSessionState;
    if (!parsed || !Array.isArray(parsed.exercises) || parsed.exercises.length === 0) return null;
    if (parsed.phase === "idle" || parsed.phase === "completed") return null;
    // Ignore sessions older than 8 hours
    if (Date.now() - (parsed.sessionStartedAtMs || 0) > 8 * 60 * 60 * 1000) {
      safeStorageRemove(GUIDED_STORAGE_KEY);
      safeStorageRemove(LEGACY_GUIDED_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const WorkoutTimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Legacy / Quick Rest state (timestamp-backed for drift immunity)
  const [isActive, setIsActive] = useState<boolean>(false);
  const [workoutTitle, setWorkoutTitle] = useState<string>("Active Session");
  const [exercises, setExercises] = useState<ActiveExerciseInfo[]>([]);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState<number>(0);
  const [currentSet, setCurrentSet] = useState<number>(1);
  const [totalSets, setTotalSets] = useState<number>(3);
  const [phase, setPhase] = useState<TimerPhase>("idle");
  const [secondsRemaining, setSecondsRemaining] = useState<number>(60);
  const [totalPhaseDuration, setTotalPhaseDuration] = useState<number>(60);
  const [elapsedWorkoutSeconds, setElapsedWorkoutSeconds] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(false);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = safeStorageGet("fit_timer_sound");
    return saved !== null ? saved === "true" : true;
  });
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => {
    const saved = safeStorageGet("fit_timer_voice");
    return saved !== null ? saved === "true" : false;
  });

  // Global Admin Timer Settings + Guided Timer Session
  const [globalTimerSettings, setGlobalTimerSettings] = useState<GlobalTimerSettings>(() =>
    loadCachedGlobalTimerSettings()
  );
  const [guidedSession, setGuidedSession] = useState<UniversalTimerSessionState | null>(() =>
    restoreGuidedSession()
  );
  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now());

  const phaseEndAtRef = useRef<number>(0);
  const workoutStartAtRef = useRef<number>(0);
  const secondsRemainingRef = useRef<number>(60);
  const recordedSessionsRef = useRef<Set<string>>(new Set());
  const lastWarnSecRef = useRef<string>("");

  secondsRemainingRef.current = secondsRemaining;

  useEffect(() => {
    const unsub = subscribeTimerSettings((nextSettings) => {
      setGlobalTimerSettings(nextSettings);
    });
    return () => unsub();
  }, []);

  // Persist guided session safely
  useEffect(() => {
    if (guidedSession && guidedSession.phase !== "idle" && guidedSession.phase !== "completed") {
      try {
        safeStorageSet(GUIDED_STORAGE_KEY, JSON.stringify(guidedSession));
      } catch {
        // ignore storage limits
      }
    } else if (!guidedSession) {
      safeStorageRemove(GUIDED_STORAGE_KEY);
    }
  }, [guidedSession]);

  const currentExercise = useMemo(
    () => exercises[currentExerciseIndex] || (isActive ? { name: workoutTitle || "Current Exercise" } : null),
    [exercises, currentExerciseIndex, isActive, workoutTitle]
  );

  const speakText = useCallback(
    (text: string) => {
      if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.08;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore
      }
    },
    [voiceEnabled]
  );

  // Persist sound and voice preferences
  useEffect(() => {
    safeStorageSet("fit_timer_sound", soundEnabled.toString());
  }, [soundEnabled]);

  useEffect(() => {
    safeStorageSet("fit_timer_voice", voiceEnabled.toString());
  }, [voiceEnabled]);

  // Helper to commit completed guided session to Firestore
  const commitCompletedGuidedSession = useCallback(
    (session: UniversalTimerSessionState, elapsedSec: number) => {
      if (!session || recordedSessionsRef.current.has(session.sessionId)) return;
      recordedSessionsRef.current.add(session.sessionId);
      const total = session.exercises.length;
      const doneEx = Math.min(total, Math.max(1, session.currentExerciseIndex + 1));
      void recordGuidedWorkoutSession({
        sessionId: session.sessionId,
        uid: getVerifiedFirebaseUid(),
        workoutTitle: session.workoutTitle,
        category: session.category,
        programId: session.programId,
        dayNumber: session.dayNumber,
        durationSec: Math.max(1, elapsedSec),
        exercisesCompleted: doneEx,
        totalExercises: total,
        setsCompleted: Math.max(1, session.completedSetsCount),
      });
    },
    []
  );

  // Timestamp-accurate ticker for BOTH Quick Rest & Guided Session
  useEffect(() => {
    const quickRunning = isActive && !isPaused && phase !== "completed" && phase !== "idle";
    const guidedRunning =
      Boolean(guidedSession) &&
      !guidedSession?.isPaused &&
      guidedSession?.phase !== "completed" &&
      guidedSession?.phase !== "idle";

    if (!quickRunning && !guidedRunning) return;

    let lastSecBucket = Math.floor(Date.now() / 1000);
    const id = window.setInterval(() => {
      const now = Date.now();
      const secBucket = Math.floor(now / 1000);
      if (secBucket !== lastSecBucket) {
        lastSecBucket = secBucket;
        setClockNowMs(now);
      }

      // 1) Legacy quick rest & stopwatch updates
      if (quickRunning) {
        if (workoutStartAtRef.current > 0) {
          setElapsedWorkoutSeconds(Math.max(0, Math.floor((now - workoutStartAtRef.current) / 1000)));
        }

        if (phase === "rest" || phase === "prep") {
          const rem = Math.max(0, Math.ceil((phaseEndAtRef.current - now) / 1000));
          if (rem !== secondsRemainingRef.current) {
            secondsRemainingRef.current = rem;
            setSecondsRemaining(rem);
            if (rem <= 3 && rem > 0) {
              if (soundEnabled) playTickTone();
              if (voiceEnabled) speakText(String(rem));
            }
            if (rem === 0) {
              if (soundEnabled) playChimeTone();
              if (globalTimerSettings.hapticsEnabled) void triggerHaptic("medium");
              speakText(phase === "rest" ? "Rest finished! Ready for the next set." : "Start exercise!");
              setPhase("work");
            }
          }
        }
      }

      // 2) Guided Workout Timer auto-transitions
      if (guidedRunning && guidedSession) {
        const currentEx = guidedSession.exercises[guidedSession.currentExerciseIndex];
        if (!currentEx) return;

        if (guidedSession.phase === "prep" || guidedSession.phase === "rest" || (guidedSession.phase === "work" && guidedSession.workMode === "countdown")) {
          const rem = Math.max(0, Math.ceil((guidedSession.phaseEndsAtMs - now) / 1000));
          const warnKey = `${guidedSession.sessionId}:${guidedSession.phase}:${guidedSession.currentExerciseIndex}:${guidedSession.currentSet}:${rem}`;
          if (
            rem > 0 &&
            rem <= (globalTimerSettings.countdownWarningSec || 3) &&
            lastWarnSecRef.current !== warnKey
          ) {
            lastWarnSecRef.current = warnKey;
            if (soundEnabled) playTickTone();
          }

          if (rem <= 0) {
            setGuidedSession((prev) => {
              if (!prev || prev.isPaused) return prev;
              const transitionNow = Date.now();
              const ex = prev.exercises[prev.currentExerciseIndex];
              if (!ex) return prev;

              if (prev.phase === "prep") {
                if (soundEnabled) playChimeTone();
                if (globalTimerSettings.hapticsEnabled) void triggerHaptic("medium");
                speakText(`Start ${ex.name}`);
                const workDur =
                  prev.workMode === "countdown"
                    ? Math.max(10, ex.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
                    : 0;
                return {
                  ...prev,
                  phase: "work",
                  phaseStartedAtMs: transitionNow,
                  phaseEndsAtMs: workDur > 0 ? transitionNow + workDur * 1000 : 0,
                  pausedRemainingSec: workDur,
                };
              }

              if (prev.phase === "work" && prev.workMode === "countdown") {
                const targetSets = Math.max(1, Number(ex.sets) || 3);
                const isLastSetOfEx = prev.currentSet >= targetSets;
                const isLastExercise = prev.currentExerciseIndex >= prev.exercises.length - 1;
                const nextCompletedSets = prev.completedSetsCount + 1;

                if (isLastSetOfEx && isLastExercise) {
                  if (soundEnabled) playCompleteFanfare();
                  if (globalTimerSettings.hapticsEnabled) void triggerHaptic("heavy");
                  speakText("Workout completed!");
                  const completedState: UniversalTimerSessionState = {
                    ...prev,
                    phase: "completed",
                    completedSetsCount: nextCompletedSets,
                    pausedElapsedSec: Math.max(1, Math.floor((transitionNow - prev.sessionStartedAtMs) / 1000)),
                    phaseStartedAtMs: transitionNow,
                    phaseEndsAtMs: transitionNow,
                  };
                  commitCompletedGuidedSession(completedState, completedState.pausedElapsedSec);
                  return completedState;
                }

                const restSec = resolveExerciseRestSeconds(ex, prev.category, globalTimerSettings);
                if (soundEnabled) playChimeTone();
                if (globalTimerSettings.hapticsEnabled) void triggerHaptic("medium");
                speakText(`Rest for ${restSec} seconds`);
                return {
                  ...prev,
                  phase: "rest",
                  completedSetsCount: nextCompletedSets,
                  phaseStartedAtMs: transitionNow,
                  phaseEndsAtMs: transitionNow + restSec * 1000,
                  pausedRemainingSec: restSec,
                };
              }

              if (prev.phase === "rest") {
                const targetSets = Math.max(1, Number(ex.sets) || 3);
                let nextExIdx = prev.currentExerciseIndex;
                let nextSetNum = prev.currentSet + 1;

                if (nextSetNum > targetSets) {
                  if (prev.currentExerciseIndex < prev.exercises.length - 1) {
                    nextExIdx = prev.currentExerciseIndex + 1;
                    nextSetNum = 1;
                  } else {
                    if (soundEnabled) playCompleteFanfare();
                    if (globalTimerSettings.hapticsEnabled) void triggerHaptic("heavy");
                    const completedState: UniversalTimerSessionState = {
                      ...prev,
                      phase: "completed",
                      pausedElapsedSec: Math.max(1, Math.floor((transitionNow - prev.sessionStartedAtMs) / 1000)),
                      phaseStartedAtMs: transitionNow,
                      phaseEndsAtMs: transitionNow,
                    };
                    commitCompletedGuidedSession(completedState, completedState.pausedElapsedSec);
                    return completedState;
                  }
                }

                const nextExObj = prev.exercises[nextExIdx];
                const workDur =
                  prev.workMode === "countdown"
                    ? Math.max(10, nextExObj?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
                    : 0;
                if (soundEnabled) playChimeTone();
                if (globalTimerSettings.hapticsEnabled) void triggerHaptic("medium");
                speakText(`Go! ${nextExObj?.name || "Next set"}`);

                return {
                  ...prev,
                  currentExerciseIndex: nextExIdx,
                  currentSet: nextSetNum,
                  phase: "work",
                  phaseStartedAtMs: transitionNow,
                  phaseEndsAtMs: workDur > 0 ? transitionNow + workDur * 1000 : 0,
                  pausedRemainingSec: workDur,
                };
              }

              return prev;
            });
          }
        }
      }
    }, 250);

    return () => window.clearInterval(id);
  }, [
    isActive,
    isPaused,
    phase,
    guidedSession,
    soundEnabled,
    voiceEnabled,
    speakText,
    globalTimerSettings,
    commitCompletedGuidedSession,
  ]);

  // ========================== LEGACY / QUICK REST ACTIONS ==========================

  const startWorkout = useCallback(
    (options: {
      title: string;
      exercises?: (string | { name: string; sets?: number; restDuration?: number })[];
      restDuration?: number;
    }) => {
      const now = Date.now();
      const formattedExercises: ActiveExerciseInfo[] = (options.exercises || []).map((ex) => {
        if (typeof ex === "string") {
          return { name: ex, targetSets: 3, restDuration: options.restDuration || 60 };
        }
        return {
          name: ex.name,
          targetSets: ex.sets || 3,
          restDuration: ex.restDuration || options.restDuration || 60,
        };
      });

      workoutStartAtRef.current = now;
      const defaultRest = formattedExercises[0]?.restDuration || options.restDuration || 60;
      phaseEndAtRef.current = now + defaultRest * 1000;

      setWorkoutTitle(options.title || "Workout Session");
      setExercises(formattedExercises);
      setCurrentExerciseIndex(0);
      setCurrentSet(1);
      setTotalSets(formattedExercises[0]?.targetSets || 3);
      setPhase("work");
      setIsActive(true);
      setIsPaused(false);
      setIsMinimized(false);
      setElapsedWorkoutSeconds(0);
      setSecondsRemaining(defaultRest);
      setTotalPhaseDuration(defaultRest);

      speakText(`Starting ${options.title || "workout"}. Good luck!`);
    },
    [speakText]
  );

  const startQuickRest = useCallback(
    (seconds: number = 60, exerciseName?: string, setNum?: number, totSets?: number) => {
      const now = Date.now();
      const safeSec = Math.max(5, Math.round(seconds));
      if (!workoutStartAtRef.current) workoutStartAtRef.current = now;
      phaseEndAtRef.current = now + safeSec * 1000;

      setIsActive(true);
      setPhase("rest");
      setSecondsRemaining(safeSec);
      setTotalPhaseDuration(safeSec);
      setIsPaused(false);

      if (exerciseName) {
        setWorkoutTitle(exerciseName);
        if (exercises.length === 0 || !exercises.some((e) => e.name === exerciseName)) {
          setExercises([{ name: exerciseName, targetSets: totSets || 3, restDuration: safeSec }]);
          setCurrentExerciseIndex(0);
        }
      }
      if (setNum !== undefined) setCurrentSet(setNum);
      if (totSets !== undefined) setTotalSets(totSets);

      speakText(`Resting for ${safeSec} seconds.`);
    },
    [exercises, speakText]
  );

  const startActiveSet = useCallback((exerciseName?: string, setNum?: number, totSets?: number) => {
    if (!workoutStartAtRef.current) workoutStartAtRef.current = Date.now();
    setIsActive(true);
    setPhase("work");
    setIsPaused(false);
    if (exerciseName) setWorkoutTitle(exerciseName);
    if (setNum !== undefined) setCurrentSet(setNum);
    if (totSets !== undefined) setTotalSets(totSets);
  }, []);

  const pauseTimer = useCallback(() => {
    setIsPaused(true);
  }, []);

  const resumeTimer = useCallback(() => {
    const now = Date.now();
    phaseEndAtRef.current = now + secondsRemainingRef.current * 1000;
    workoutStartAtRef.current = now - elapsedWorkoutSeconds * 1000;
    setIsPaused(false);
  }, [elapsedWorkoutSeconds]);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => {
      if (prev) {
        const now = Date.now();
        phaseEndAtRef.current = now + secondsRemainingRef.current * 1000;
        workoutStartAtRef.current = now - elapsedWorkoutSeconds * 1000;
        return false;
      }
      return true;
    });
  }, [elapsedWorkoutSeconds]);

  const addSeconds = useCallback((secondsToAdd: number) => {
    const next = Math.max(0, secondsRemainingRef.current + secondsToAdd);
    secondsRemainingRef.current = next;
    phaseEndAtRef.current = Date.now() + next * 1000;
    setSecondsRemaining(next);
    setTotalPhaseDuration((oldTot) => Math.max(oldTot, next));
  }, []);

  const setRestDuration = useCallback((seconds: number) => {
    const safeSec = Math.max(5, Math.round(seconds));
    const now = Date.now();
    if (!workoutStartAtRef.current) workoutStartAtRef.current = now;
    phaseEndAtRef.current = now + safeSec * 1000;
    secondsRemainingRef.current = safeSec;
    setSecondsRemaining(safeSec);
    setTotalPhaseDuration(safeSec);
    setPhase("rest");
    setIsPaused(false);
  }, []);

  const skipRest = useCallback(() => {
    setPhase("work");
    setSecondsRemaining(0);
    if (currentSet < totalSets) {
      setCurrentSet((prev) => prev + 1);
    } else if (currentExerciseIndex < exercises.length - 1) {
      setCurrentExerciseIndex((prev) => prev + 1);
      setCurrentSet(1);
      const nextEx = exercises[currentExerciseIndex + 1];
      if (nextEx) setTotalSets(nextEx.targetSets || 3);
    }
    speakText("Next set started.");
  }, [currentSet, totalSets, currentExerciseIndex, exercises, speakText]);

  const nextExercise = useCallback(() => {
    if (currentExerciseIndex < exercises.length - 1) {
      setCurrentExerciseIndex((prev) => prev + 1);
      setCurrentSet(1);
      const nextEx = exercises[currentExerciseIndex + 1];
      if (nextEx) setTotalSets(nextEx.targetSets || 3);
      setPhase("work");
      speakText(`Up next: ${exercises[currentExerciseIndex + 1]?.name}`);
    } else {
      setPhase("completed");
      speakText("Workout session completed! Outstanding work.");
    }
  }, [currentExerciseIndex, exercises, speakText]);

  const prevExercise = useCallback(() => {
    if (currentExerciseIndex > 0) {
      setCurrentExerciseIndex((prev) => prev - 1);
      setCurrentSet(1);
      const prevEx = exercises[currentExerciseIndex - 1];
      if (prevEx) setTotalSets(prevEx.targetSets || 3);
      setPhase("work");
    }
  }, [currentExerciseIndex, exercises]);

  const stopWorkout = useCallback(() => {
    setIsActive(false);
    setPhase("idle");
    setSecondsRemaining(0);
    setElapsedWorkoutSeconds(0);
    setIsPaused(false);
    workoutStartAtRef.current = 0;
  }, []);

  // ========================== UNIVERSAL GUIDED WORKOUT ACTIONS ==========================

  const startGuidedWorkout = useCallback(
    (options: StartGuidedWorkoutOptions) => {
      const cleanExercises = (options.exercises || []).filter((ex) => ex && ex.name);
      if (cleanExercises.length === 0) return;

      const now = Date.now();
      const cat = normalizeCategoryId(options.category);
      const safeStart = Math.max(0, Math.min(options.startIndex || 0, cleanExercises.length - 1));
      const workMode = options.workMode || "stopwatch";
      const firstEx = cleanExercises[safeStart];
      const prepSeconds = options.skipPrep ? 0 : 5;
      const initialPhase: GuidedTimerPhase = prepSeconds > 0 ? "prep" : "work";
      const initialWorkDur =
        workMode === "countdown"
          ? Math.max(10, firstEx.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
          : 0;

      const phaseDur = initialPhase === "prep" ? prepSeconds : initialWorkDur;

      // Clear legacy quick-rest popup to avoid overlapping overlays
      setIsActive(false);
      setPhase("idle");

      setClockNowMs(now);
      setGuidedSession({
        sessionId: `ws_${now}_${Math.random().toString(36).slice(2, 7)}`,
        workoutTitle: options.title || "Guided Training Session",
        category: cat,
        programId: options.programId,
        dayNumber: options.dayNumber,
        exercises: cleanExercises,
        currentExerciseIndex: safeStart,
        currentSet: 1,
        phase: initialPhase,
        phaseStartedAtMs: now,
        phaseEndsAtMs: phaseDur > 0 ? now + phaseDur * 1000 : 0,
        pausedRemainingSec: phaseDur,
        pausedElapsedSec: 0,
        sessionStartedAtMs: now,
        isPaused: false,
        isMinimized: false,
        showFullscreen: true,
        completedSetsCount: 0,
        workMode,
      });

      if (soundEnabled) playBeep(587.33, 120, "sine");
      if (globalTimerSettings.hapticsEnabled) void triggerHaptic("light");
      speakText(`Starting ${options.title}. Get ready for ${firstEx.name}.`);
    },
    [globalTimerSettings, soundEnabled, speakText]
  );

  const completeGuidedSet = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev) return prev;
      const now = Date.now();
      const ex = prev.exercises[prev.currentExerciseIndex];
      if (!ex) return prev;

      const targetSets = Math.max(1, Number(ex.sets) || 3);
      const isLastSetOfEx = prev.currentSet >= targetSets;
      const isLastExercise = prev.currentExerciseIndex >= prev.exercises.length - 1;
      const nextCompletedSets = prev.completedSetsCount + 1;

      if (isLastSetOfEx && isLastExercise) {
        if (soundEnabled) playCompleteFanfare();
        if (globalTimerSettings.hapticsEnabled) void triggerHaptic("heavy");
        speakText("Workout completed! Outstanding effort.");
        const elapsed = prev.isPaused
          ? prev.pausedElapsedSec
          : Math.max(1, Math.floor((now - prev.sessionStartedAtMs) / 1000));
        const completedState: UniversalTimerSessionState = {
          ...prev,
          phase: "completed",
          isPaused: false,
          completedSetsCount: nextCompletedSets,
          pausedElapsedSec: elapsed,
          phaseStartedAtMs: now,
          phaseEndsAtMs: now,
        };
        commitCompletedGuidedSession(completedState, elapsed);
        return completedState;
      }

      if (!globalTimerSettings.autoStartRestAfterWork) {
        // Advance directly to next set or exercise if auto-rest is disabled in admin settings
        let nextExIdx = prev.currentExerciseIndex;
        let nextSetNum = prev.currentSet + 1;
        if (nextSetNum > targetSets) {
          nextExIdx += 1;
          nextSetNum = 1;
        }
        const nextExObj = prev.exercises[nextExIdx];
        const workDur =
          prev.workMode === "countdown"
            ? Math.max(10, nextExObj?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
            : 0;
        if (soundEnabled) playChimeTone();
        return {
          ...prev,
          currentExerciseIndex: nextExIdx,
          currentSet: nextSetNum,
          phase: "work",
          isPaused: false,
          completedSetsCount: nextCompletedSets,
          phaseStartedAtMs: now,
          phaseEndsAtMs: workDur > 0 ? now + workDur * 1000 : 0,
          pausedRemainingSec: workDur,
        };
      }

      const restSec = resolveExerciseRestSeconds(ex, prev.category, globalTimerSettings);
      if (soundEnabled) playChimeTone();
      if (globalTimerSettings.hapticsEnabled) void triggerHaptic("medium");
      speakText(`Rest for ${restSec} seconds.`);

      return {
        ...prev,
        phase: "rest",
        isPaused: false,
        completedSetsCount: nextCompletedSets,
        phaseStartedAtMs: now,
        phaseEndsAtMs: now + restSec * 1000,
        pausedRemainingSec: restSec,
      };
    });
  }, [commitCompletedGuidedSession, globalTimerSettings, soundEnabled, speakText]);

  const pauseGuidedSession = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev || prev.isPaused || prev.phase === "completed") return prev;
      const now = Date.now();
      const rem = prev.phaseEndsAtMs > 0 ? Math.max(0, Math.ceil((prev.phaseEndsAtMs - now) / 1000)) : 0;
      const elapsed = Math.max(0, Math.floor((now - prev.sessionStartedAtMs) / 1000));
      return {
        ...prev,
        isPaused: true,
        pausedRemainingSec: rem,
        pausedElapsedSec: elapsed,
      };
    });
  }, []);

  const resumeGuidedSession = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev || !prev.isPaused || prev.phase === "completed") return prev;
      const now = Date.now();
      const rem = Math.max(0, prev.pausedRemainingSec);
      const totalElapsed = Math.max(0, prev.pausedElapsedSec);
      return {
        ...prev,
        isPaused: false,
        sessionStartedAtMs: now - totalElapsed * 1000,
        phaseStartedAtMs: prev.phase === "work" && prev.workMode === "stopwatch" ? now - totalElapsed * 1000 : now,
        phaseEndsAtMs: rem > 0 ? now + rem * 1000 : 0,
      };
    });
  }, []);

  const toggleGuidedPause = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev || prev.phase === "completed") return prev;
      const now = Date.now();
      if (!prev.isPaused) {
        const rem = prev.phaseEndsAtMs > 0 ? Math.max(0, Math.ceil((prev.phaseEndsAtMs - now) / 1000)) : 0;
        const elapsed = Math.max(0, Math.floor((now - prev.sessionStartedAtMs) / 1000));
        return { ...prev, isPaused: true, pausedRemainingSec: rem, pausedElapsedSec: elapsed };
      }
      const rem = Math.max(0, prev.pausedRemainingSec);
      return {
        ...prev,
        isPaused: false,
        sessionStartedAtMs: now - Math.max(0, prev.pausedElapsedSec) * 1000,
        phaseStartedAtMs: now,
        phaseEndsAtMs: rem > 0 ? now + rem * 1000 : 0,
      };
    });
  }, []);

  const skipGuidedRest = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev) return prev;
      const now = Date.now();
      const ex = prev.exercises[prev.currentExerciseIndex];
      const targetSets = Math.max(1, Number(ex?.sets) || 3);

      let nextExIdx = prev.currentExerciseIndex;
      let nextSetNum = prev.currentSet;

      if (prev.phase === "rest") {
        if (prev.currentSet < targetSets) {
          nextSetNum = prev.currentSet + 1;
        } else if (prev.currentExerciseIndex < prev.exercises.length - 1) {
          nextExIdx = prev.currentExerciseIndex + 1;
          nextSetNum = 1;
        } else {
          if (soundEnabled) playCompleteFanfare();
          const elapsed = Math.max(1, Math.floor((now - prev.sessionStartedAtMs) / 1000));
          const completedState: UniversalTimerSessionState = {
            ...prev,
            phase: "completed",
            isPaused: false,
            pausedElapsedSec: elapsed,
          };
          commitCompletedGuidedSession(completedState, elapsed);
          return completedState;
        }
      }

      const nextExObj = prev.exercises[nextExIdx];
      const workDur =
        prev.workMode === "countdown"
          ? Math.max(10, nextExObj?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
          : 0;

      if (soundEnabled) playChimeTone();
      if (globalTimerSettings.hapticsEnabled) void triggerHaptic("light");

      return {
        ...prev,
        currentExerciseIndex: nextExIdx,
        currentSet: nextSetNum,
        phase: "work",
        isPaused: false,
        phaseStartedAtMs: now,
        phaseEndsAtMs: workDur > 0 ? now + workDur * 1000 : 0,
        pausedRemainingSec: workDur,
      };
    });
  }, [commitCompletedGuidedSession, globalTimerSettings, soundEnabled]);

  const addGuidedRestSeconds = useCallback((delta: number) => {
    setGuidedSession((prev) => {
      if (!prev) return prev;
      const now = Date.now();
      const curRem = prev.isPaused
        ? prev.pausedRemainingSec
        : prev.phaseEndsAtMs > 0
          ? Math.max(0, Math.ceil((prev.phaseEndsAtMs - now) / 1000))
          : 0;
      const nextRem = Math.max(5, Math.min(600, curRem + delta));
      return {
        ...prev,
        pausedRemainingSec: nextRem,
        phaseEndsAtMs: prev.isPaused ? prev.phaseEndsAtMs : now + nextRem * 1000,
      };
    });
  }, []);

  const nextGuidedExercise = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev) return prev;
      const now = Date.now();
      if (prev.currentExerciseIndex < prev.exercises.length - 1) {
        const nextIdx = prev.currentExerciseIndex + 1;
        const nextEx = prev.exercises[nextIdx];
        const workDur =
          prev.workMode === "countdown"
            ? Math.max(10, nextEx?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
            : 0;
        return {
          ...prev,
          currentExerciseIndex: nextIdx,
          currentSet: 1,
          phase: "work",
          isPaused: false,
          phaseStartedAtMs: now,
          phaseEndsAtMs: workDur > 0 ? now + workDur * 1000 : 0,
          pausedRemainingSec: workDur,
        };
      }
      if (soundEnabled) playCompleteFanfare();
      const elapsed = Math.max(1, Math.floor((now - prev.sessionStartedAtMs) / 1000));
      const completedState: UniversalTimerSessionState = {
        ...prev,
        phase: "completed",
        isPaused: false,
        pausedElapsedSec: elapsed,
      };
      commitCompletedGuidedSession(completedState, elapsed);
      return completedState;
    });
  }, [commitCompletedGuidedSession, globalTimerSettings, soundEnabled]);

  const prevGuidedExercise = useCallback(() => {
    setGuidedSession((prev) => {
      if (!prev || prev.currentExerciseIndex <= 0) return prev;
      const now = Date.now();
      const prevIdx = prev.currentExerciseIndex - 1;
      const prevEx = prev.exercises[prevIdx];
      const workDur =
        prev.workMode === "countdown"
          ? Math.max(10, prevEx?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40)
          : 0;
      return {
        ...prev,
        currentExerciseIndex: prevIdx,
        currentSet: 1,
        phase: "work",
        isPaused: false,
        phaseStartedAtMs: now,
        phaseEndsAtMs: workDur > 0 ? now + workDur * 1000 : 0,
        pausedRemainingSec: workDur,
      };
    });
  }, [globalTimerSettings]);

  const stopGuidedSession = useCallback(
    (saveIfWorked: boolean = true) => {
      setGuidedSession((prev) => {
        if (prev && saveIfWorked && prev.completedSetsCount > 0 && prev.phase !== "completed") {
          const elapsed = prev.isPaused
            ? prev.pausedElapsedSec
            : Math.max(1, Math.floor((Date.now() - prev.sessionStartedAtMs) / 1000));
          commitCompletedGuidedSession(prev, elapsed);
        }
        return null;
      });
      safeStorageRemove(GUIDED_STORAGE_KEY);
    },
    [commitCompletedGuidedSession]
  );

  const setGuidedMinimized = useCallback((minimized: boolean) => {
    setGuidedSession((prev) => (prev ? { ...prev, isMinimized: minimized, showFullscreen: !minimized } : prev));
  }, []);

  const setGuidedFullscreen = useCallback((fullscreen: boolean) => {
    setGuidedSession((prev) => (prev ? { ...prev, showFullscreen: fullscreen, isMinimized: !fullscreen } : prev));
  }, []);

  const guidedSecondsRemaining = useMemo(() => {
    if (!guidedSession) return 0;
    if (guidedSession.phase === "completed" || guidedSession.phase === "idle") return 0;
    if (guidedSession.isPaused) return guidedSession.pausedRemainingSec;
    if (guidedSession.phaseEndsAtMs > 0) {
      return Math.max(0, Math.ceil((guidedSession.phaseEndsAtMs - clockNowMs) / 1000));
    }
    return 0;
  }, [guidedSession, clockNowMs]);

  const guidedPhaseDuration = useMemo(() => {
    if (!guidedSession) return 60;
    if (guidedSession.phase === "prep") return 5;
    if (guidedSession.phase === "rest") {
      const ex = guidedSession.exercises[guidedSession.currentExerciseIndex];
      const baseRest = resolveExerciseRestSeconds(ex, guidedSession.category, globalTimerSettings);
      return Math.max(baseRest, guidedSecondsRemaining);
    }
    if (guidedSession.phase === "work" && guidedSession.workMode === "countdown") {
      const ex = guidedSession.exercises[guidedSession.currentExerciseIndex];
      return Math.max(10, ex?.workSeconds || globalTimerSettings.defaultWorkDurationSec || 40);
    }
    return 60;
  }, [guidedSession, globalTimerSettings, guidedSecondsRemaining]);

  const guidedElapsedSeconds = useMemo(() => {
    if (!guidedSession) return 0;
    if (guidedSession.phase === "completed" || guidedSession.isPaused) {
      return guidedSession.pausedElapsedSec;
    }
    return Math.max(0, Math.floor((clockNowMs - guidedSession.sessionStartedAtMs) / 1000));
  }, [guidedSession, clockNowMs]);

  const toggleMinimize = useCallback(() => setIsMinimized((prev) => !prev), []);
  const toggleSound = useCallback(() => setSoundEnabled((prev) => !prev), []);
  const toggleVoice = useCallback(() => setVoiceEnabled((prev) => !prev), []);

  const timerContextValue = useMemo<WorkoutTimerContextType>(
    () => ({
      isActive,
      workoutTitle,
      exercises,
      currentExerciseIndex,
      currentExercise,
      currentSet,
      totalSets,
      phase,
      secondsRemaining,
      totalPhaseDuration,
      elapsedWorkoutSeconds,
      isPaused,
      isMinimized,
      soundEnabled,
      voiceEnabled,
      startWorkout,
      startQuickRest,
      startActiveSet,
      pauseTimer,
      resumeTimer,
      togglePause,
      addSeconds,
      setRestDuration,
      skipRest,
      nextExercise,
      prevExercise,
      stopWorkout,
      toggleMinimize,
      setMinimized: setIsMinimized,
      toggleSound,
      toggleVoice,

      globalTimerSettings,
      guidedSession,
      guidedSecondsRemaining,
      guidedPhaseDuration,
      guidedElapsedSeconds,
      startGuidedWorkout,
      completeGuidedSet,
      pauseGuidedSession,
      resumeGuidedSession,
      toggleGuidedPause,
      skipGuidedRest,
      addGuidedRestSeconds,
      nextGuidedExercise,
      prevGuidedExercise,
      stopGuidedSession,
      setGuidedMinimized,
      setGuidedFullscreen,
    }),
    [
      isActive,
      workoutTitle,
      exercises,
      currentExerciseIndex,
      currentExercise,
      currentSet,
      totalSets,
      phase,
      secondsRemaining,
      totalPhaseDuration,
      elapsedWorkoutSeconds,
      isPaused,
      isMinimized,
      soundEnabled,
      voiceEnabled,
      startWorkout,
      startQuickRest,
      startActiveSet,
      pauseTimer,
      resumeTimer,
      togglePause,
      addSeconds,
      setRestDuration,
      skipRest,
      nextExercise,
      prevExercise,
      stopWorkout,
      toggleMinimize,
      toggleSound,
      toggleVoice,
      globalTimerSettings,
      guidedSession,
      guidedSecondsRemaining,
      guidedPhaseDuration,
      guidedElapsedSeconds,
      startGuidedWorkout,
      completeGuidedSet,
      pauseGuidedSession,
      resumeGuidedSession,
      toggleGuidedPause,
      skipGuidedRest,
      addGuidedRestSeconds,
      nextGuidedExercise,
      prevGuidedExercise,
      stopGuidedSession,
      setGuidedMinimized,
      setGuidedFullscreen,
    ]
  );

  return (
    <WorkoutTimerContext.Provider value={timerContextValue}>
      {children}
    </WorkoutTimerContext.Provider>
  );
};

export const useWorkoutTimer = () => {
  const context = useContext(WorkoutTimerContext);
  if (!context) {
    throw new Error("useWorkoutTimer must be used within a WorkoutTimerProvider");
  }
  return context;
};
