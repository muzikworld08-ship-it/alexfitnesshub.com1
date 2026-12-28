import React, { useState, useEffect, useRef } from "react";
import { useApp } from "../context/AppContext";
import { triggerAppBack } from "../utils/backNavigation";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import { 
  Award, BookOpen, Brain, CheckCircle2, ChevronRight, Clock, Coffee, 
  Flame, Heart, Lock, Play, RotateCcw, Shield, Sparkles, Dumbbell, 
  Move, Droplets, Moon, Apple, Activity, Check, Trophy, AlertTriangle, 
  Lightbulb, ChevronLeft, Calendar, Sparkle, Mail, Send
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import { doc, getDoc } from "firebase/firestore";
import { db, safeFirestoreSetDoc, getVerifiedFirebaseUid } from "../lib/firebase";
import { queueLifestyleAcademyReminderEmail } from "../lib/mailTriggers";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { findMatchingExercise, isExerciseMatch } from "../utils/exerciseMatching";
import WorkoutCelebrationModal from "./WorkoutCelebrationModal";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import { recordDailyWorkoutCompletion, getProgramWaitState } from "../utils/programWaitManager";
import { getWorkoutForProgramAndDay } from "../data/challengeEngineDatabase";
import { subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveAthleteTier } from "../utils/athleteContext";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { SequentialWorkoutExercise } from "../utils/sequentialWorkoutPlayer";
import { resolveExerciseFormInstructions, sanitizeFormInstructions } from "../utils/formInstructions";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { MemberScheduleCustomizer } from "./MemberScheduleCustomizer";
import UnassignedDayCard from "./UnassignedDayCard";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { useProgramCatalog } from "../hooks/useProgramCatalog";

// Define TypeScript structures for Lifestyle Academy
interface ChallengeData {
  id: number;
  title: string;
  isFree: boolean;
  subtitle: string;
  icon: React.ReactNode;
  themeColor: string;
  explanation: string;
  whyToday: string;
  risks: string[];
  benefits: string[];
  scienceNote: string;
  habits: {
    hydrationOz: number;
    nutritionTip: string;
    sleepHours: number;
    recoveryTip: string;
  };
}

// 10 Lifestyle Challenges Metadata
const LIFESTYLE_CHALLENGES: ChallengeData[] = [
  {
    id: 1,
    title: "AI Desk Body Syndrome",
    isFree: true,
    subtitle: "Reverse rounded shoulders, forward neck slumps, and rigid spinal alignments.",
    icon: <Activity className="w-6 h-6" />,
    themeColor: "from-blue-500 to-indigo-600",
    explanation: "Desk Body Syndrome is a musculoskeletal imbalance caused by prolonged typing, mouse usage, and staring at screens. It is characterized by overactive chest muscles, underactive upper back muscles, and a protruding chin that strains the neck.",
    whyToday: "Modern screens hold our gaze downwards. Over-reliance on laptops and chairs molds our spinal column into an unnatural C-shape instead of a healthy S-curve.",
    risks: [
      "Chronic neck pain and tension headaches",
      "Reduced lung capacity due to a compressed ribcage",
      "Anterior Pelvic Tilt and lower back compensation"
    ],
    benefits: [
      "Confident, upright posture and expanded chest capacity",
      "Immediate reduction in tension headaches and neck fatigue",
      "Enhanced physical presence and mechanical lifting leverage"
    ],
    scienceNote: "Biomechanical studies show every inch of forward head tilt adds an extra 10 lbs of pressure on the cervical spine.",
    habits: {
      hydrationOz: 90,
      nutritionTip: "Consume collagen-rich bone broth and vitamin C to reinforce spinal tendon repair.",
      sleepHours: 8,
      recoveryTip: "Perform 1 minute of scapular wall slides for every hour seated."
    }
  },
  {
    id: 2,
    title: "Digital Obesity",
    isFree: true,
    subtitle: "Combat modern high-dopamine screen time weight gain and metabolic stagnation.",
    icon: <Apple className="w-6 h-6" />,
    themeColor: "from-emerald-500 to-teal-600",
    explanation: "Digital Obesity describes the metabolic down-regulation resulting from screen-bound sedentary patterns. Continuous visual overstimulation from feeds triggers passive snacking while keeping your muscle tissue locked in low-consumption states.",
    whyToday: "Instant meal deliveries, automated transit, and algorithm-optimized apps reward complete immobility while feeding us highly palatable, calorie-dense foods.",
    risks: [
      "Insulin resistance and rapid visceral fat accumulation",
      "Depleted baseline energy reserves and brain fog",
      "Elevated systemic inflammation and low HRV scores"
    ],
    benefits: [
      "Pristine blood glucose control and enhanced fat oxidation",
      "Constant steady-state physical energy throughout the day",
      "Improved sleep depth and mental resilience"
    ],
    scienceNote: "Slowing down your visual consumption reduces circulating cortisol, directly limiting visceral fat storage triggers.",
    habits: {
      hydrationOz: 100,
      nutritionTip: "Intermittent fasting format: Keep a solid 12-hour fasting window to restore baseline insulin levels.",
      sleepHours: 7,
      recoveryTip: "Walk completely screen-free for 15 minutes after your heaviest dinner."
    }
  },
  {
    id: 3,
    title: "Muscle Loss Epidemic",
    isFree: false,
    subtitle: "Defeat age-related sarcopenia and sedentary lean mass deterioration.",
    icon: <Dumbbell className="w-6 h-6" />,
    themeColor: "from-red-500 to-orange-600",
    explanation: "Our bodies operate on a strict 'use it or lose it' muscle preservation code. Without deliberate heavy loading, modern lifestyle prompts our metabolism to shed energy-expensive skeletal muscle fiber, replacing it with passive adipose tissue.",
    whyToday: "Our daily lives require zero physical resistance. We lift no heavy loads, pull no resistance items, and carry no water, resulting in structural muscle wastage.",
    risks: [
      "Slower metabolic rate making weight gain highly effortless",
      "Joint instability, especially inside vulnerable knees and shoulder capsules",
      "Early frailty and compromised physical independence"
    ],
    benefits: [
      "Sculpted, active lean frame that burns calories even at complete rest",
      "Ironclad joint security and reduced risk of physical injury",
      "Enhanced insulin receptor density in muscle tissue"
    ],
    scienceNote: "After age 30, adults lose 3% to 8% of muscle mass per decade without consistent, structured resistance training.",
    habits: {
      hydrationOz: 110,
      nutritionTip: "Target 1.6g of high-quality protein per kilogram of body weight, focusing on lean meat, fish, and egg whites.",
      sleepHours: 8,
      recoveryTip: "Prioritize eccentric control (slow lowering phases) during your workouts to stimulate muscle repair."
    }
  },
  {
    id: 4,
    title: "Sitting Disease",
    isFree: false,
    subtitle: "Overcome physiological vascular shutdown from sitting >6 hours daily.",
    icon: <Move className="w-6 h-6" />,
    themeColor: "from-amber-500 to-yellow-600",
    explanation: "Sitting Disease is the scientific term used to describe systemic metabolic shutdown. When sitting, electrical activity in the legs drops to zero, calorie burning drops to 1 per minute, and arterial blood flow drops substantially.",
    whyToday: "From office chairs to car commutes and couches, we spend an average of 9.3 hours per day seated, bypassing our body's built-in muscle pumps.",
    risks: [
      "Inhibited lipoprotein lipase (LPL) activity causing poor blood lipid clearance",
      "Vascular stiffness and lower-limb fluid pooling",
      "Gluteal amnesia (deactivated glutes) leading to lumbar spine overload"
    ],
    benefits: [
      "Instant restoration of vascular circulation and high metabolic rate",
      "Activated posterior chain that stabilizes the lower back and pelvis",
      "Drastic reduction in late-afternoon brain fog"
    ],
    scienceNote: "Studies show standing up for just 2 minutes every 30 minutes improves blood sugar regulation by over 11%.",
    habits: {
      hydrationOz: 95,
      nutritionTip: "Increase potassium and leafy greens intake to facilitate dynamic blood pressure regulation.",
      sleepHours: 8,
      recoveryTip: "Adopt a stand-to-work setup or complete 20 bodyweight squats every 2 hours."
    }
  },
  {
    id: 5,
    title: "Stress Burnout Syndrome",
    isFree: false,
    subtitle: "Reset hyper-sympathetic cortisol spikes and recover deep nervous energy.",
    icon: <Brain className="w-6 h-6" />,
    themeColor: "from-purple-500 to-pink-600",
    explanation: "Stress Burnout occurs when your sympathetic nervous system is perpetually activated without receiving a physiological safety signal. Chronic work deadlines, notification alerts, and lack of motion pool cortisol in the body.",
    whyToday: "Unchecked digital inputs never allow the nervous system to enter parasympathetic rest. We are always on, always reacting, and rarely resting.",
    risks: [
      "Chronic systemic inflammation and suppressed immune response",
      "Sleep disruption and fragmented REM patterns",
      "Adrenal fatigue, constant anxiety, and physical exhaustion"
    ],
    benefits: [
      "Calm, focused mind and stable morning cortisol curves",
      "Dramatically deeper sleep and refreshed recovery scores",
      "Improved emotional patience and enhanced concentration"
    ],
    scienceNote: "Deep physical mobility and parasympathetic breathing stimulate the vagus nerve, which acts as a brake on stress response.",
    habits: {
      hydrationOz: 90,
      nutritionTip: "Avoid high doses of caffeine after 12:00 PM to protect adrenal gland sensitivity.",
      sleepHours: 8,
      recoveryTip: "Practice the 4-7-8 deep breathing technique for 3 minutes before sleep."
    }
  },
  {
    id: 6,
    title: "Low Energy Lifestyle",
    isFree: false,
    subtitle: "Supercharge dormant mitochondria and restore standard metabolic vigor.",
    icon: <Flame className="w-6 h-6" />,
    themeColor: "from-orange-500 to-red-600",
    explanation: "A Low Energy Lifestyle is characterized by mitochondrial stagnation. When we minimize physical demands, our cells optimize by reducing their energy output, leading to persistent daily fatigue.",
    whyToday: "We consume artificial light, process sugars, and limit motion, forcing our cellular energy centers to down-regulate their natural ATP output.",
    risks: [
      "Persistent brain fog and cognitive resistance to focus",
      "Reduced cardiac stroke volume and low cardiorespiratory baseline",
      "Increased dependence on chemical stimulants"
    ],
    benefits: [
      "Natural morning alertness without immediate caffeine dependency",
      "Superb physical stamina to breeze through long active days",
      "Elevated calorie burn capacity at all times"
    ],
    scienceNote: "Physical training triggers mitochondrial biogenesis—the actual creation of new energy-producing cells inside your muscles.",
    habits: {
      hydrationOz: 110,
      nutritionTip: "Consume complex carbs paired with healthy fats to avoid high blood sugar spikes.",
      sleepHours: 8,
      recoveryTip: "Expose your eyes to raw outdoor sunlight for 10 minutes within an hour of waking."
    }
  },
  {
    id: 7,
    title: "Core Weakness Crisis",
    isFree: false,
    subtitle: "Secure your abdominal shield and eliminate heavy lumbar load transfers.",
    icon: <Shield className="w-6 h-6" />,
    themeColor: "from-cyan-500 to-blue-600",
    explanation: "A weak core is the single greatest cause of adult back pain. Sitting deactivates your abdominal wall and glutes, leaving your lower spine to bear the entire mechanical weight of your torso during daily movements.",
    whyToday: "Modern seating relieves our abdominal stabilizer muscles of their natural posture duties, causing them to atrophy.",
    risks: [
      "Lumbar disc herniation and acute lower back muscle spasms",
      "Poor transfer of force during compound exercises",
      "Compromised balance, hip misalignment, and knee wear"
    ],
    benefits: [
      "An ironclad abdominal corset that supports and protects your spine",
      "Enhanced physical power in squats, deadlifts, and daily carrying",
      "Pain-free standing, running, and physical agility"
    ],
    scienceNote: "The core is not just your abs; it is a 3D box of muscles including the transverse abdominis, obliques, and pelvic floor stabilizers.",
    habits: {
      hydrationOz: 90,
      nutritionTip: "Supplement with minerals like magnesium to prevent deep muscle cramps and optimize core firing patterns.",
      sleepHours: 7,
      recoveryTip: "Practice abdominal bracing (vacuum pulls) for 10 reps every morning."
    }
  },
  {
    id: 8,
    title: "Metabolic Slowdown",
    isFree: false,
    subtitle: "Ignite sluggish cellular fires and elevate baseline fat oxidation.",
    icon: <Droplets className="w-6 h-6" />,
    themeColor: "from-teal-500 to-blue-600",
    explanation: "Metabolic Slowdown happens when a sedentary lifestyle and poor lean muscle mass signal your body to conserve energy, locking you in a continuous fat-storing mode.",
    whyToday: "Processed high-glycemic foods coupled with zero movement slow down our active thyroid hormone output, lowering baseline body temperature.",
    risks: [
      "Extremely rapid fat gain even from modest portion sizes",
      "Persistent cold sensitivity and sluggish physical reflexes",
      "Declining vascular health and lipid profiles"
    ],
    benefits: [
      "Rapid nutrient partitioning—food is stored as muscle fuel, not fat",
      "High natural thermogenic temperature and quick physical recovery",
      "Effortless maintenance of lean, healthy body fat percentages"
    ],
    scienceNote: "Building just 5 lbs of lean muscle increases your resting metabolic rate by 50 to 150 calories daily, indefinitely.",
    habits: {
      hydrationOz: 120,
      nutritionTip: "Incorporate metabolism-boosting ginger, garlic, and green tea into your nutritional profile.",
      sleepHours: 8,
      recoveryTip: "Engage in cold water therapy or cool showers to trigger active brown adipose tissue calorie burn."
    }
  },
  {
    id: 9,
    title: "Mobility Decline",
    isFree: false,
    subtitle: "Break up fibrotic tissue restrictions and restore youthful joint elasticity.",
    icon: <Sparkles className="w-6 h-6" />,
    themeColor: "from-violet-500 to-fuchsia-600",
    explanation: "Mobility Decline is the gradual stiffening of muscle fascia and joint capsules due to limited movement ranges. This restriction shortens muscle tissue, making common movements rigid and injury-prone.",
    whyToday: "Seated living rarely challenges our joints to move through full athletic paths, causing our soft tissues to adaptively shorten.",
    risks: [
      "Shortened ligaments resulting in joint compression and early arthritis",
      "Loss of ability to perform deep, natural squat depths or high reaches",
      "High risk of muscle tears during minor athletic activities"
    ],
    benefits: [
      "Effortless, fluid daily movement with springy fascia elasticity",
      "Maximized athletic range of motion to secure correct lifting form",
      "Decreased chronic joint friction, pain, and stiffness"
    ],
    scienceNote: "Fascial tissue is dynamic; it responds to mechanical tension by synthesizing fresh, flexible collagen networks.",
    habits: {
      hydrationOz: 100,
      nutritionTip: "Consume high-quality omega-3 fatty acids from fish oils to keep joint surfaces well lubricated.",
      sleepHours: 8,
      recoveryTip: "Perform 5 minutes of focused hip opening mobility drills before your morning shower."
    }
  },
  {
    id: 10,
    title: "Healthy Aging Challenge",
    isFree: false,
    subtitle: "Protect cognitive pathways, retain critical bone density, and live fully.",
    icon: <Award className="w-6 h-6" />,
    themeColor: "from-rose-500 to-red-600",
    explanation: "Aging doesn't require physical decline. The 'Healthy Aging Challenge' integrates modern resistance mechanics, posture correction, and balance training to maintain physical autonomy and vitality for decades.",
    whyToday: "Modern comfort encourages older adults to withdraw from physically challenging tasks, accelerating bone density loss and motor nerve decay.",
    risks: [
      "Fragile bones (osteoporosis) prone to major fractures from simple trips",
      "Neuromuscular decline leading to loss of physical balance",
      "Loss of independent movement and cognitive decline"
    ],
    benefits: [
      "Dense, strong bone structures and robust neuromuscular balance",
      "Sharp cognitive reflexes and high natural dopamine levels",
      "Complete physical independence and active movement confidence"
    ],
    scienceNote: "Weight-bearing resistance exercises are the primary stimulus for osteoblast activity, directly building new bone minerals.",
    habits: {
      hydrationOz: 90,
      nutritionTip: "Ensure adequate calcium and vitamin D3 intake to support active bone mineral density.",
      sleepHours: 8,
      recoveryTip: "Incorporate balance-focused single-leg stands for 1 minute while brushing your teeth."
    }
  }
];

// Helper to generate Stretching routines dynamically (8-10 comprehensive routines)
const getStretchingRoutine = (title: string) => {
  return [
    {
      phase: "Warm Up",
      name: "Primal Cat-Cow Spinal Waves",
      duration: "90 seconds",
      sets: "2 sets",
      benefits: "Lubricates the spinal vertebrae and warms the deep core stabilizers.",
      instructions: "On hands and knees, slowly arch your spine up to the ceiling, then dip it down while elevating your gaze."
    },
    {
      phase: "Upper Body",
      name: "Seated Thoracic Extension & Twist",
      duration: "60 seconds per side",
      sets: "2 sets",
      benefits: "Decompresses the upper back and opens up a tight chest wall.",
      instructions: "Place hands behind your head, pull elbows wide, puff your chest forward, and rotate your ribcage side-to-side."
    },
    {
      phase: "Upper Body",
      name: "Active Arm Circles & Shoulder Opener",
      duration: "60 seconds",
      sets: "2 sets",
      benefits: "Increases synovia in glenohumeral joints and releases traps.",
      instructions: "Extend arms wide and make smooth circular rotations, gradually expanding diameter."
    },
    {
      phase: "Lower Body",
      name: "90/90 Active Hip Opener",
      duration: "60 seconds per hip",
      sets: "2 sets",
      benefits: "Decompresses tight hip capsules and relieves lower back load transfer.",
      instructions: "Sit on the floor with legs folded at 90-degree angles in front and to the side. Lean your chest gently over your front leg."
    },
    {
      phase: "Lower Body",
      name: "World's Greatest Stretch & Lunge",
      duration: "60 seconds per side",
      sets: "2 sets",
      benefits: "Opens hip flexors, thoracic spine, and hamstrings simultaneously.",
      instructions: "Step forward into a deep lunge, drop inside elbow to floor, then rotate arm towards ceiling."
    },
    {
      phase: "Posterior Chain",
      name: "Full Posterior Muscle Release Stretch",
      duration: "75 seconds",
      sets: "2 sets",
      benefits: "Releases tight hamstrings, calves, and lumbar tension.",
      instructions: "Hinge at the hips, keeping soft bend in knees, reach toward toes and take deep relaxed breaths."
    },
    {
      phase: "Anterior Chain",
      name: "Prone Cobra Chest Opener",
      duration: "60 seconds",
      sets: "2 sets",
      benefits: "Strengthens rhomboids and restores natural lumbar curvature.",
      instructions: "Lie flat on stomach, lift upper chest off ground, roll shoulders back and squeeze glutes."
    },
    {
      phase: "Mobility Focus",
      name: "Ankle Dorsiflexion & Calcaneal Mobilization",
      duration: "45 seconds per side",
      sets: "3 sets",
      benefits: "Improves ankle mobility, allowing for deeper and safer squat biomechanics.",
      instructions: "Drive your knee forward over your toes while keeping your heel firmly planted on the ground."
    },
    {
      phase: "Cool Down",
      name: "Deep Diaphragmatic Box Breathing",
      duration: "120 seconds",
      sets: "1 set",
      benefits: "Activates the parasympathetic nervous system, lowering cortisol and resting heart rate.",
      instructions: "Inhale through your nose for 4 seconds, hold for 4, exhale for 4, and hold empty for 4 seconds."
    }
  ];
};

// Helper to generate Workout Program adhering strictly to authoritative Admin Challenge Engine
const getDynamicWorkoutProgram = (
  challengeTitle: string, 
  level: "Beginner" | "Intermediate" | "Advanced", 
  location: "Home" | "Gym",
  track?: string
) => {
  const days = [1, 2, 3, 4, 5, 6];
  return days.map(dNum => {
    const enginePlan = getWorkoutForProgramAndDay("lifestyle_academy", dNum, undefined, { fitnessLevel: level, track });
    const dayTitle = enginePlan.meta.title || `Day ${dNum}: ${enginePlan.meta.category}`;
    const warmUp = enginePlan.meta.isCardioOnly 
      ? "Dynamic Hip & Ankle Aerobic Prep - 5 mins"
      : "Y-T-W Scapular Raises & Cat-Cow Mobility - 2 sets of 12 reps";

    const mappedExercises = (enginePlan.exercises || []).map(ex => ({
      id: ex.id,
      exerciseId: (ex as any).exerciseId || ex.id,
      name: ex.exerciseName || (ex as any).name,
      reps: ex.reps || (level === "Beginner" ? "3 sets of 10" : level === "Intermediate" ? "4 sets of 12" : "4 sets of 15"),
      rest: ex.restTime || "60 seconds",
      coaching: ex.instructions?.[0] || (ex.coachingCues?.[0] as string) || "Execute with deliberate tempo and strict postural alignment.",
      formInstructions: sanitizeFormInstructions((ex as any).formInstructions),
      gifUrl: ex.gifUrl || (ex as any).customMediaUrl || ""
    }));

    return {
      day: dayTitle,
      warmUp,
      exercises: mappedExercises,
      coolDown: "90/90 Hip Stretch & Spine Decompression - 2 minutes"
    };
  });
};

export default function LifestyleFitnessAcademy() {
  const { user, setView, exercises, programProgress, recordProgramStopPoint, markProgramWorkoutComplete } = useApp();
  const academyChallengeStorageKey = `fit_academy_active_challenge_${user?.uid || "guest"}`;
  const academyDayStorageKey = `fit_academy_day_idx_${user?.uid || "guest"}`;
  const [activeChallengeId, setActiveChallengeId] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem(academyChallengeStorageKey);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    } catch {}
    const progChallenge = programProgress?.lifestyle_academy?.challengeId;
    return typeof progChallenge === "number" && progChallenge > 0 ? progChallenge : null;
  });
  const [activeTab, setActiveTab] = useState<"education" | "stretching" | "workout" | "habits">("workout");
  const [selectedAcademyDayIdx, setSelectedAcademyDayIdx] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(academyDayStorageKey);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const [scheduleOverridesTick, setScheduleOverridesTick] = useState<number>(0);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState<boolean>(false);
  const hasAutoLedRef = useRef<boolean>(false);

  useEffect(() => {
    const unsub = subscribeScheduleOverrides(() => setScheduleOverridesTick(t => t + 1));
    return () => {
      unsub();
    };
  }, []);

  // User Profile from App Context
  const resolvedTier = resolveAthleteTier(user);
  const userLevel = (resolvedTier.charAt(0).toUpperCase() + resolvedTier.slice(1)) as "Beginner" | "Intermediate" | "Advanced";
  const userLocation = (user?.trainingLocation as "Home" | "Gym") || "Home";
  const [selectedTrack, setSelectedTrack] = useState<"Men" | "Women">(() => (
    user?.gender?.toLowerCase() === "female" ? "Women" : "Men"
  ));

  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState<number>(0);
  const {
    resolvedSchedule,
    memberState,
    isDayCompleted,
    savingPreferences,
    saveWeeklySchedulePreferences,
    recordCompletedDay
  } = useUniversalProgramSchedule({
    programId: "lifestyle_academy",
    dayNumber: selectedAcademyDayIdx + 1,
    track: selectedTrack.toLowerCase(),
    tier: resolvedTier
  });
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone("lifestyle_academy", selectedAcademyDayIdx + 1);

  // Keep position on activeTab change
  const [showSubscriptionAlert, setShowSubscriptionAlert] = useState<string | null>(null);
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCount: number;
  } | null>(null);

  // Email trigger state variables
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [customEmail, setCustomEmail] = useState("");

  const handleSendEmailTrigger = async (challenge: ChallengeData) => {
    const targetEmail = user?.email || customEmail;
    if (!targetEmail || !targetEmail.includes("@")) {
      setEmailStatus({ success: false, message: "Please enter a valid email address." });
      return;
    }

    setIsSendingEmail(true);
    setEmailStatus(null);

    // Calculate completed tasks for this course
    const completedForThisChallenge = Object.keys(progress)
      .filter(key => key.startsWith(`c${challenge.id}_`))
      .filter(key => progress[key]).length;

    try {
      await queueLifestyleAcademyReminderEmail(
        targetEmail,
        user?.displayName || "Academy Athlete",
        challenge.title,
        completedForThisChallenge,
        userLevel,
        userLocation
      );
      setEmailStatus({ 
        success: true, 
        message: `✓ Action plan dispatched! Check ${targetEmail} shortly.` 
      });
    } catch (err) {
      console.error("Failed to send email trigger:", err);
      setEmailStatus({ success: false, message: "Could not dispatch email. Please try again." });
    } finally {
      setIsSendingEmail(false);
    }
  };

  // State for tracking progress
  const [progress, setProgress] = useState<Record<string, boolean>>({});
  const [waterCount, setWaterCount] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);

  // Unique key for storage based on user UID or local guest
  const storageKey = user ? `fit_academy_progress_${user.uid}` : "fit_academy_progress_guest";
  const waterKey = user ? `fit_academy_water_${user.uid}` : "fit_academy_water_guest";
  const streakKey = user ? `fit_academy_streak_${user.uid}` : "fit_academy_streak_guest";

  // Load progress on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setProgress(JSON.parse(saved));
      
      const savedWater = localStorage.getItem(waterKey);
      if (savedWater) setWaterCount(parseInt(savedWater) || 0);

      const savedStreak = localStorage.getItem(streakKey);
      if (savedStreak) setStreak(parseInt(savedStreak) || 0);
    } catch (e) {}
  }, [storageKey, waterKey, streakKey]);

  // Sync to local storage & quiet Firestore integration (safely catching quota limits)
  const saveProgress = async (newProgress: Record<string, boolean>) => {
    setProgress(newProgress);
    try {
      localStorage.setItem(storageKey, JSON.stringify(newProgress));
      
      const authUid = getVerifiedFirebaseUid(user?.uid);
      if (authUid) {
        // Quietly back up to Firestore
        const userProgressRef = doc(db, "user_academy_progress", authUid);
        await safeFirestoreSetDoc(userProgressRef, {
          progress: newProgress,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      }
    } catch (err) {
      console.warn("Quiet sync to Firestore failed (local state is preserved):", err);
    }
  };

  const handleWaterClick = (amt: number) => {
    const nextVal = Math.max(0, waterCount + amt);
    setWaterCount(nextVal);
    try {
      localStorage.setItem(waterKey, nextVal.toString());
    } catch (e) {}
  };

  const toggleCheck = (id: string, skipCelebrationModal = false) => {
    const updated = { ...progress, [id]: !progress[id] };
    saveProgress(updated);

    // Calculate streak reward dynamically when checking a core habit
    if (updated[id] && id.includes("habit")) {
      const currentStreak = streak + 1;
      setStreak(currentStreak);
      try {
        localStorage.setItem(streakKey, currentStreak.toString());
      } catch (e) {}
    }

    if (updated[id] && markProgramWorkoutComplete) {
      markProgramWorkoutComplete(
        "lifestyle_academy",
        id,
        activeChallengeId || 1,
        activeChallengeId || 1,
        1
      );
    }

    if (updated[id] && id.includes("workout_complete")) {
      const dayNum = activeChallengeId || 1;
      recordDailyWorkoutCompletion("programs_academy", dayNum);
      void recordCompletedDay({
        caloriesBurned: 350,
        durationMinutes: 40,
        dayNumber: selectedAcademyDayIdx + 1
      });
      if (!skipCelebrationModal) {
        setCelebrationModalData({
          isOpen: true,
          completedDay: dayNum,
          totalDays: 12,
          streakCount: Math.max(1, streak),
          caloriesBurned: 350,
          exercisesCount: 6
        });
      }
    }
  };

  // Auto-lead straight to saved stopped course & workout GIF player on open
  useEffect(() => {
    if (hasAutoLedRef.current) return;
    if (activeChallengeId) {
      const ch = LIFESTYLE_CHALLENGES.find(c => c.id === activeChallengeId);
      const isPrem = hasPaidAccess(user);
      if (ch && isPrem) {
        hasAutoLedRef.current = true;
        setActiveTab("workout");
        scrollToGifPlayer("academy-gif-player-stage");
      } else if (ch && !isPrem) {
        setActiveChallengeId(null);
      }
    }
  }, [activeChallengeId, user]);

  // Sync stop point to central AppContext & localStorage whenever activeChallengeId or day updates
  useEffect(() => {
    try {
      if (activeChallengeId) {
        localStorage.setItem(academyChallengeStorageKey, String(activeChallengeId));
      }
      localStorage.setItem(academyDayStorageKey, String(selectedAcademyDayIdx));
    } catch {}
    if (activeChallengeId && recordProgramStopPoint) {
      const challenge = LIFESTYLE_CHALLENGES.find(c => c.id === activeChallengeId);
      if (challenge) {
        recordProgramStopPoint(
          "lifestyle_academy",
          `Challenge ${challenge.id}: ${challenge.title} (Day ${selectedAcademyDayIdx + 1})`,
          `lfa-c${challenge.id}-d${selectedAcademyDayIdx + 1}`,
          selectedAcademyDayIdx + 1,
          1,
          {
            challengeId: challenge.id,
            challengeTitle: challenge.title
          }
        );
      }
    }
  }, [activeChallengeId, selectedAcademyDayIdx]);

  // Check if premium logic and open straight into Workout GIF player
  const handleChallengeClick = (challenge: ChallengeData) => {
    if (!hasPaidAccess(user)) {
      redirectToUpgradePricing(challenge.title, setView);
      return;
    }
    setActiveChallengeId(challenge.id);
    setActiveTab("workout");
    scrollToGifPlayer("academy-gif-player-stage");
  };

  const activeChallenge = LIFESTYLE_CHALLENGES.find(c => c.id === activeChallengeId);

  // Progression States for current challenge
  const isScienceCompleted = activeChallenge ? (progress[`c${activeChallenge.id}_science_complete`] || false) : false;
  const isStretchingCompleted = activeChallenge ? (progress[`c${activeChallenge.id}_stretching_complete`] || false) : false;
  const isWorkoutCompleted = activeChallenge ? (progress[`c${activeChallenge.id}_workout_complete`] || false) : false;

  const stretchingUnlocked = isScienceCompleted;
  const workoutUnlocked = isStretchingCompleted;
  const habitsUnlocked = isStretchingCompleted;

  const getMatchedExerciseName = (targetName: string): string => {
    if (!targetName) return "";
    const auth = resolveAuthenticExercise(targetName);
    return auth.name;
  };

  // Total Academy Progress Metrics
  const totalCoursesUnlocked = hasPaidAccess(user) ? 10 : 0;
  const totalTasksCompleted = Object.values(progress).filter(Boolean).length;
  const calculatedProgressPercentage = totalCoursesUnlocked > 0 ? Math.min(100, Math.round((totalTasksCompleted / (totalCoursesUnlocked * 8)) * 100)) || 0 : 0;

  const { programs: catalogPrograms } = useProgramCatalog(false);
  const academyCatalogEntry = catalogPrograms.find((p) => p.id === "lifestyle_academy");
  const academyTitle = academyCatalogEntry?.title || "Programs & Academy";
  const academyShortDesc =
    academyCatalogEntry?.shortDescription ||
    "Structured workout programs, training plans and fitness education.";
  const academyHeroImage =
    academyCatalogEntry?.heroImageUrl ||
    academyCatalogEntry?.thumbnailUrl ||
    "/assets/programs/programs-academy.jpg";

  const showAcademyExecutionMode = isWorkoutExecutionMode && Boolean(activeChallenge) && activeTab === "workout";
  const shouldShowAcademyStage = (): boolean => !showAcademyExecutionMode;

  if (shouldShowAcademyStage()) {
    const targetChallenge = activeChallenge || LIFESTYLE_CHALLENGES[0];
    const academyDays = getDynamicWorkoutProgram(
      targetChallenge.title,
      userLevel,
      userLocation,
      selectedTrack.toLowerCase()
    );
    const safeDayIdx = Math.min(selectedAcademyDayIdx, Math.max(0, academyDays.length - 1));
    const dayProg = academyDays[safeDayIdx];
    const activeSourceExercises =
      resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
        ? resolvedSchedule.workoutExercises
        : dayProg?.exercises || [];
    const lfaWait = getProgramWaitState("programs_academy", user?.timeZone);
    const isLfaStrictLocked = Boolean(
      lfaWait.isWaiting && lfaWait.completedDay > 0
    );
    return (
      <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-transparent">
        <GymPageBackdrop tone="obsidian" />
        <ProgramTodayStage
          programId="programs_academy"
          programName={academyTitle}
          dayNumber={safeDayIdx + 1}
          totalDays={Math.max(academyDays.length, 1)}
          weekdayLabel={resolvedSchedule.weekdayLabel}
          dateKey={resolvedSchedule.dateKey}
          exerciseCount={activeSourceExercises.length}
          isCompleted={Boolean(progress[`c${targetChallenge.id}_workout_complete`] || isDayCompleted)}
          track={selectedTrack}
          onTrackChange={setSelectedTrack}
          isLockedCooldown={isLfaStrictLocked}
          completedDay={lfaWait.completedDay}
          nextDay={lfaWait.nextDay}
          nextUnlockAt={lfaWait.nextUnlockAt}
          onUnlocked={() => setSelectedAcademyDayIdx(Math.max(0, lfaWait.nextDay - 1))}
          isRestDay={Boolean(resolvedSchedule.isRestDay)}
          restNotes={resolvedSchedule.notes}
          isCardioOnly={Boolean(resolvedSchedule.isCardioOnly)}
          cardioDistanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
          cardioNotes={resolvedSchedule.cardioPlan?.notes || resolvedSchedule.notes}
          isCombined={Boolean(resolvedSchedule.isCombined)}
          combinedCardioDone={combinedCardioDone}
          onFinishCardio={markCombinedCardioDone}
          onCompleteSpecialDay={() => toggleCheck(`c${targetChallenge.id}_workout_complete`)}
          onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
          nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
          nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
          onStartWorkout={() => {
            if (!activeChallenge) {
              if (!hasPaidAccess(user)) {
                redirectToUpgradePricing(academyTitle, setView);
                return;
              }
              handleChallengeClick(targetChallenge);
            }
            setActiveTab("workout");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onChatWithCoach={() => setView("coach")}
          coachDescription="Need form cues, posture fixes, or lifestyle coaching for today's academy session? Chat with your AI coach."
        />
      </div>
    );
  }

  return (
    <div id="academy-root-container" className="max-w-5xl mx-auto px-2 sm:px-6 lg:px-8 py-4 sm:py-10 font-sans w-full max-w-full overflow-x-hidden bg-transparent text-white space-y-5 sm:space-y-8">
      <GymPageBackdrop tone="obsidian" />

      {!showAcademyExecutionMode && (
        <>
      {/* 1. CLEAN UNOBSTRUCTED PROGRAM HERO BANNER */}
      <ProgramHeroBanner
        title={academyTitle}
        shortDescription={academyShortDesc}
        heroImageUrl={academyHeroImage}
        fallbackImageUrl="/assets/programs/programs-academy.jpg"
        duration={academyCatalogEntry?.duration || "12 Weeks"}
        difficulty={academyCatalogEntry?.difficulty || "All Levels"}
        isPremium={Boolean(academyCatalogEntry?.isPremium)}
        enrolled={Boolean(programProgress?.lifestyle_academy?.enrolled || totalTasksCompleted > 0)}
        currentDay={programProgress?.lifestyle_academy?.currentDay || 1}
        progressPercent={calculatedProgressPercentage}
        onBackToChallenges={() => triggerAppBack()}
        backLabel="Back"
        onPrimaryCta={() => {
          if (activeChallenge) {
            setActiveTab("workout");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            handleChallengeClick(LIFESTYLE_CHALLENGES[0]);
          }
        }}
        primaryCtaLabel={activeChallenge ? "Start Workout" : "Start Academy Track"}
      />

      {/* Compact Academy Score & Cloud Sync Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#242424] rounded-2xl px-4 py-3 flex items-center gap-3">
          <Trophy className="w-5 h-5 text-[#D4AF37] shrink-0" />
          <div>
            <span className="block text-[10px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Academy Score</span>
            <span className="text-sm sm:text-base font-black text-white">{totalTasksCompleted} Completed Actions</span>
          </div>
        </div>
        <div className="bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#242424] rounded-2xl px-4 py-3 flex items-center gap-3">
          <Flame className="w-5 h-5 text-[#E10600] shrink-0" />
          <div>
            <span className="block text-[10px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Consistency Streak</span>
            <span className="text-sm sm:text-base font-black text-white">{streak} Habits Kept</span>
          </div>
        </div>
        <div className="bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#242424] rounded-2xl px-4 py-3 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400">Sync Status</span>
          <CloudSyncStatusBadge compact />
        </div>
      </div>
        </>
      )}

      {/* Subscription Limit Warning Modal */}
      <AnimatePresence>
        {showSubscriptionAlert && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setShowSubscriptionAlert(null)} />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-[#121216] rounded-3xl p-8 border border-[#E5E5E5] dark:border-neutral-800 shadow-2xl text-center space-y-6"
            >
              <div className="mx-auto w-16 h-16 rounded-full bg-[#E53935]/15 border border-[#E53935]/35 flex items-center justify-center">
                <Lock className="w-8 h-8 text-[#E53935]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-black uppercase text-[#171717] dark:text-white">Premium Academy Course</h3>
                <p className="text-sm text-[#555555] dark:text-neutral-300 leading-relaxed">
                  {showSubscriptionAlert}
                </p>
              </div>
              <div className="pt-2 flex flex-col gap-3">
                <button
                  onClick={() => {
                    setShowSubscriptionAlert(null);
                    setView("pricing");
                  }}
                  className="w-full min-h-[44px] py-3.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
                >
                  UPGRADE FOR UNLIMITED ACCESS
                </button>
                <button
                  onClick={() => setShowSubscriptionAlert(null)}
                  className="w-full min-h-[44px] py-3 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-300 rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer border border-[#E5E5E5] dark:border-neutral-800"
                >
                  Maybe Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {!activeChallenge ? (
        // 2. DASHBOARD VIEW: COURSE MATRIX
        <div className="space-y-12">
          
          {/* Progress Tracker Card */}
          <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-[2rem] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xs dark:shadow-none">
            <div className="space-y-2 max-w-md text-left">
              <h2 className="text-xl font-black uppercase text-[#171717] dark:text-white">Overall Academic Progress</h2>
              <p className="text-xs text-[#555555] dark:text-neutral-400">
                You have completed {totalTasksCompleted} daily actions out of {totalCoursesUnlocked * 8} target milestones inside your unlocked educational courses.
              </p>
              <div className="w-full bg-[#EFEFEF] dark:bg-neutral-800 h-2.5 rounded-full overflow-hidden mt-3">
                <div 
                  className="bg-gradient-to-r from-[#E53935] to-[#D4AF37] h-full rounded-full transition-all duration-500" 
                  style={{ width: `${calculatedProgressPercentage}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-4 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 shrink-0 shadow-xs">
              <Droplets className="w-8 h-8 text-sky-500 dark:text-sky-400 fill-sky-500/20" />
              <div className="text-left">
                <span className="block text-[9px] font-bold text-[#666666] dark:text-neutral-400 uppercase tracking-wider">DAILY WATER TARGET</span>
                <span className="text-lg font-black text-[#171717] dark:text-white">{waterCount} Cups / 8 Cups</span>
                <div className="flex gap-2 mt-1">
                  <button onClick={() => handleWaterClick(1)} className="min-w-[40px] min-h-[36px] px-2.5 py-1 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-700 dark:text-sky-300 rounded-lg text-xs font-black uppercase transition cursor-pointer">+</button>
                  <button onClick={() => handleWaterClick(-1)} className="min-w-[40px] min-h-[36px] px-2.5 py-1 bg-white dark:bg-black hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-400 rounded-lg text-xs font-black uppercase transition cursor-pointer">-</button>
                </div>
              </div>
            </div>
          </div>

          {/* Grid layout for 10 challenges */}
          <div className="space-y-6">
            <div className="text-left border-b border-[#E5E5E5] dark:border-neutral-800 pb-3 flex flex-wrap gap-2 justify-between items-end">
              <div>
                <h3 className="text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight">Select a Lifestyle Challenge</h3>
                <p className="text-xs text-[#555555] dark:text-neutral-400">Pick any topic below to access actionable routines & plans.</p>
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-[#E53935]/10 dark:bg-[#E53935]/15 border border-[#E53935]/30 text-[#C62828] dark:text-[#FF8A80]">{totalCoursesUnlocked}/10 Courses Active</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {LIFESTYLE_CHALLENGES.map((challenge) => {
                const isPremiumLocked = !hasPaidAccess(user);
                const challengeProgress = Object.keys(progress)
                  .filter(key => key.startsWith(`c${challenge.id}_`))
                  .filter(key => progress[key]).length;

                return (
                  <div
                    key={challenge.id}
                    onClick={() => handleChallengeClick(challenge)}
                    className="group relative rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] hover:border-[#E53935]/50 p-6 flex flex-col justify-between cursor-pointer transition-all duration-300 hover:shadow-xl hover:-translate-y-1 text-left shadow-xs dark:shadow-none"
                  >
                    <div className="space-y-4">
                      {/* Icon Banner */}
                      <div className="flex justify-between items-start">
                        <div className={`p-3 rounded-2xl bg-gradient-to-r ${challenge.themeColor} text-white shadow-md`}>
                          {challenge.icon}
                        </div>
                        {isPremiumLocked ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#8A6D12] dark:text-[#F4D06F] text-[9px] font-black uppercase tracking-wider rounded-full">
                            <Lock className="w-3 h-3" />
                            Members only
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[9px] font-black uppercase tracking-wider rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            UNLOCKED
                          </span>
                        )}
                      </div>

                      {/* Header */}
                      <div>
                        <h4 className="text-lg font-black uppercase text-[#171717] dark:text-white leading-tight group-hover:text-[#E53935] dark:group-hover:text-[#FF8A80] transition-colors">
                          {challenge.title}
                        </h4>
                        <p className="text-xs text-[#555555] dark:text-neutral-400 font-semibold mt-1">
                          {challenge.subtitle}
                        </p>
                      </div>
                    </div>

                    {/* Progress indicator */}
                    <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 mt-6 flex justify-between items-center text-xs">
                      {isPremiumLocked ? (
                        <span className="text-[#666666] dark:text-neutral-500 font-bold uppercase tracking-wider">Requires Premium Access</span>
                      ) : (
                        <span className="text-[#555555] dark:text-neutral-400 font-medium">
                          {challengeProgress} of 8 completed tasks
                        </span>
                      )}
                      <span className="p-1.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-300 group-hover:bg-[#E53935] group-hover:text-white group-hover:border-[#E53935] transition duration-200">
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        // 3. COURSE DETAIL PAGE
        <div className="space-y-6 animate-fade-in text-left">
          {!showAcademyExecutionMode && (
            <>
          {/* Back button */}
          <button 
            onClick={() => {
              try {
                localStorage.removeItem(academyChallengeStorageKey);
              } catch {}
              setActiveChallengeId(null);
            }}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-white dark:bg-[#18181D] hover:bg-[#F2F2F2] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-xs dark:shadow-none"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Academy Home
          </button>

          {/* Detail Hero banner */}
          <div className={`relative rounded-3xl sm:rounded-[2.5rem] overflow-hidden bg-gradient-to-r ${activeChallenge.themeColor} text-white p-4 sm:p-8 lg:p-10 shadow-xl w-full max-w-full border border-[var(--border)] dark:border-white/10`}>
            <div className="absolute inset-0 bg-black/35 z-0" />
            <div className="relative z-10 space-y-3 sm:space-y-4">
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-black/40 border border-[var(--border)] dark:border-white/15 backdrop-blur-md rounded-full text-[10px] font-black uppercase tracking-widest">
                COURSE MODULE {activeChallenge.id}
              </span>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase leading-tight sm:leading-none tracking-tight">
                {activeChallenge.title}
              </h2>
              <p className="text-xs sm:text-sm text-white/90 font-medium max-w-2xl leading-relaxed">
                {activeChallenge.subtitle}
              </p>
              
              <div className="pt-2 flex flex-wrap gap-2 sm:gap-4 text-xs font-bold text-white/95">
                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-black/40 border border-[var(--border)] dark:border-white/15 rounded-lg max-w-full overflow-hidden">
                  <Dumbbell className="w-4 h-4 shrink-0 text-[#D4AF37]" />
                  <span className="truncate">Adaptive Location: {userLocation}</span>
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-black/40 border border-[var(--border)] dark:border-white/15 rounded-lg max-w-full overflow-hidden">
                  <Award className="w-4 h-4 shrink-0 text-[#D4AF37]" />
                  <span className="truncate">Tailored Level: {userLevel}</span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-black/70 rounded-xl border border-[var(--border)] dark:border-white/15">
                  <button
                    type="button"
                    onClick={() => setSelectedTrack("Men")}
                    className={`px-3 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                      selectedTrack === "Men"
                        ? "bg-[#E53935] text-white shadow-xs"
                        : "text-[var(--text-muted)] dark:text-neutral-300 hover:text-white"
                    }`}
                  >
                    Men Track
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTrack("Women")}
                    className={`px-3 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                      selectedTrack === "Women"
                        ? "bg-rose-600 text-white shadow-xs"
                        : "text-[var(--text-muted)] dark:text-neutral-300 hover:text-white"
                    }`}
                  >
                    Women Track
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isScienceCompleted) toggleCheck(`c${activeChallenge.id}_science_complete`);
                    if (!isStretchingCompleted) toggleCheck(`c${activeChallenge.id}_stretching_complete`);
                    setActiveTab("workout");
                    setIsWorkoutExecutionMode(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg cursor-pointer transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Workout</span>
                </button>
              </div>
            </div>
          </div>

          {/* Segment selection tabs */}
          <div className="flex border-b border-[#E5E5E5] dark:border-neutral-800 gap-1 overflow-x-auto pb-px scrollbar-none w-full max-w-full">
            <button
              onClick={() => setActiveTab("education")}
              className={`min-h-[44px] px-3 sm:px-5 py-2.5 sm:py-3 text-[11px] sm:text-xs font-black uppercase tracking-wider border-b-2 transition whitespace-nowrap cursor-pointer shrink-0 ${
                activeTab === "education" 
                  ? "border-[#E53935] text-[#E53935]" 
                  : "border-transparent text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              1. Scientific Core {isScienceCompleted ? "✓" : ""}
            </button>
              <button
                onClick={() => {
                  setActiveTab("stretching");
                }}
                className={`min-h-[44px] px-3 sm:px-5 py-2.5 sm:py-3 text-[11px] sm:text-xs font-black uppercase tracking-wider border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  activeTab === "stretching" 
                    ? "border-[#E53935] text-[#E53935]" 
                    : "border-transparent text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                2. Stretching Routine {isStretchingCompleted ? "✓" : ""}
              </button>
              <button
                onClick={() => {
                  setActiveTab("workout");
                  scrollToGifPlayer("academy-gif-player-stage");
                }}
                className={`min-h-[44px] px-3 sm:px-5 py-2.5 sm:py-3 text-[11px] sm:text-xs font-black uppercase tracking-wider border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  activeTab === "workout" 
                    ? "border-[#E53935] text-[#E53935]" 
                    : "border-transparent text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                3. Daily Workout {isWorkoutCompleted ? "✓" : ""}
              </button>
            {habitsUnlocked && (
              <button
                onClick={() => {
                  setActiveTab("habits");
                }}
                className={`min-h-[44px] px-3 sm:px-5 py-2.5 sm:py-3 text-[11px] sm:text-xs font-black uppercase tracking-wider border-b-2 transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  activeTab === "habits" 
                    ? "border-[#E53935] text-[#E53935]" 
                    : "border-transparent text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                4. Daily Action Plan
              </button>
            )}
          </div>
            </>
          )}

          {/* Subview Contents */}
          <div className={showAcademyExecutionMode ? "max-w-6xl mx-auto w-full" : "grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 w-full max-w-full"}>
            
            {/* LEFT / CENTER 2 COLS FOR TAB CONTENT */}
            <div className={showAcademyExecutionMode ? "space-y-4 w-full min-w-0" : "lg:col-span-2 space-y-6 w-full min-w-0"}>
              
              {/* Tab 1: Educational Core */}
              {activeTab === "education" && (
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-[2rem] p-6 sm:p-8 space-y-6 shadow-xs dark:shadow-none">
                  
                  <div className="space-y-2">
                    <h3 className="text-xl font-black uppercase text-[#171717] dark:text-white flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-[#E53935]" />
                      UNDERSTANDING THE CRITICAL CHALLENGE
                    </h3>
                    <p className="text-sm text-[#444444] dark:text-neutral-300 leading-relaxed font-semibold">
                      {activeChallenge.explanation}
                    </p>
                  </div>

                  <div className="h-px bg-[#E5E5E5] dark:bg-neutral-800" />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="p-5 rounded-2xl bg-[#E53935]/10 border border-[#E53935]/25 space-y-3">
                      <h4 className="text-xs font-black uppercase text-[#C62828] dark:text-[#FF8A80] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-[#E53935]" />
                        HEALTH RISKS IF IGNORED
                      </h4>
                      <ul className="space-y-2">
                        {activeChallenge.risks.map((risk, i) => (
                          <li key={i} className="text-xs text-[#333333] dark:text-neutral-300 font-semibold flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#E53935] shrink-0 mt-1.5" />
                            {risk}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-3">
                      <h4 className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <Heart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        PHYSICAL & MENTAL BENEFITS
                      </h4>
                      <ul className="space-y-2">
                        {activeChallenge.benefits.map((benefit, i) => (
                          <li key={i} className="text-xs text-[#333333] dark:text-neutral-300 font-semibold flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0 mt-1.5" />
                            {benefit}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                    <h4 className="text-xs font-black uppercase text-[#171717] dark:text-white flex items-center gap-1.5">
                      <Brain className="w-4 h-4 text-[#E53935]" />
                      THE SCIENTIFIC CORNERSTONE
                    </h4>
                    <p className="text-xs text-[#444444] dark:text-neutral-300 font-semibold italic">
                      "{activeChallenge.scienceNote}"
                    </p>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/30 space-y-2">
                    <h4 className="text-xs font-black uppercase text-[#8A6D12] dark:text-[#F4D06F] flex items-center gap-1.5">
                      <Lightbulb className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
                      HOW ALEXFITNESSHUB SOLVES IT
                    </h4>
                    <p className="text-xs text-[#444444] dark:text-neutral-300 font-semibold leading-relaxed">
                      We target structural solutions, reinforcing the specific muscles stretched or deactivated by typical posture blocks. Our adaptive program works around your fitness parameters automatically.
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <button
                      onClick={() => {
                        if (!isScienceCompleted) {
                          toggleCheck(`c${activeChallenge.id}_science_complete`);
                        }
                        setActiveTab("stretching");
                      }}
                      className="w-full min-h-[48px] py-4 bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs sm:text-sm uppercase tracking-wider rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Mark Core Completed & Proceed to Stretching Routine</span>
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>

                </div>
              )}

              {/* Tab 2: Daily Stretching Routine */}
              {activeTab === "stretching" && (
                <div className="bg-[var(--surface)] dark:bg-[#121216] border border-[var(--border)] dark:border-neutral-800 rounded-[2rem] p-6 sm:p-8 space-y-6">
                  
                  <div className="border-b border-[var(--border)] dark:border-neutral-800 pb-3 flex justify-between items-center gap-3 flex-wrap">
                    <h3 className="text-xl font-black uppercase text-[var(--text)] dark:text-white flex items-center gap-2">
                      <Move className="w-5 h-5 text-[#D4AF37]" />
                      COACH ALEX'S STRETCHING GUIDE
                    </h3>
                    <button 
                      onClick={() => toggleCheck(`c${activeChallenge.id}_stretching_complete`)}
                      className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                        progress[`c${activeChallenge.id}_stretching_complete`]
                          ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                          : "bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 border border-[var(--border)] dark:border-neutral-700 text-neutral-200"
                      }`}
                    >
                      {progress[`c${activeChallenge.id}_stretching_complete`] ? "Stretching Done ✓" : "Mark as Done"}
                    </button>
                  </div>

                  <SequentialWorkoutPlayer
                    workoutKey={`lfa-stretch-${activeChallenge.id}`}
                    workoutTitle={`${activeChallenge.title} — Stretching Guide`}
                    subtitle="Mobility & Posture Sequence"
                    exercises={getStretchingRoutine(activeChallenge.title).map(
                      (stretch, i): SequentialWorkoutExercise => ({
                        id: `lfa-${activeChallenge.id}-stretch-${i}`,
                        name: getMatchedExerciseName(stretch.name),
                        sectionLabel: `Phase ${stretch.phase}`,
                        sets: stretch.sets,
                        reps: stretch.duration,
                        instructions: stretch.instructions,
                        formInstructions: resolveExerciseFormInstructions(
                          { name: getMatchedExerciseName(stretch.name), exerciseName: stretch.name },
                          exercises
                        ),
                        tip: stretch.benefits
                      })
                    )}
                    onCompleteWorkout={(meta) => {
                      if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                        return;
                      }
                      toggleCheck(`c${activeChallenge.id}_stretching_complete`);
                    }}
                    completeWorkoutLabel="Mark Stretching Done"
                    isWorkoutCompleted={!!progress[`c${activeChallenge.id}_stretching_complete`]}
                  />

                  <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <button
                      onClick={() => {
                        if (!isStretchingCompleted) {
                          toggleCheck(`c${activeChallenge.id}_stretching_complete`);
                        }
                        setActiveTab("workout");
                        scrollToGifPlayer("academy-gif-player-stage");
                      }}
                      className="w-full min-h-[48px] py-4 bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs sm:text-sm uppercase tracking-wider rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Mark Stretching Routine Done & Unlock Daily Workout & Action Plan</span>
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>

                </div>
              )}

              {/* Tab 3: Weekly Workout Program */}
              {activeTab === "workout" && (
                <div className={showAcademyExecutionMode ? "space-y-4" : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-[2rem] p-3.5 sm:p-8 space-y-6 shadow-xs dark:shadow-none"}>
                  {/* 5-Hour Cooldown Recovery Guard */}
                  {(() => {
                    const waitState = getProgramWaitState("programs_academy");
                    if (waitState.isWaiting && activeChallenge.id > waitState.completedDay) {
                      return (
                        <div className="space-y-3">
                          {showAcademyExecutionMode && (
                            <button
                              type="button"
                              onClick={() => setIsWorkoutExecutionMode(false)}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              <span>Back to Academy Course</span>
                            </button>
                          )}
                          <ProgramCooldownWaitingScreen
                            programId="programs_academy"
                            programName="Programs & Academy (Daily Physique Splits)"
                            completedDay={waitState.completedDay}
                            nextDay={waitState.nextDay}
                            nextUnlockAt={waitState.nextUnlockAt}
                            onReviewTodayWorkout={() => setActiveChallengeId(waitState.completedDay)}
                            onUnlocked={() => setActiveChallengeId(waitState.nextDay)}
                          />
                        </div>
                      );
                    }
                    return null;
                  })()}
                  
                  {!showAcademyExecutionMode && (
                    <>
                  <div className="border-b border-[#E5E5E5] dark:border-neutral-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-xl font-black uppercase text-[#171717] dark:text-white flex items-center gap-2">
                        <Dumbbell className="w-5 h-5 text-[#E53935]" />
                        ADAPTIVE DAILY TRAINING
                      </h3>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">
                        Scaled for <span className="text-[#9A7B1C] dark:text-[#D4AF37] font-bold">{userLevel}</span> athletes training at <span className="text-[#E53935] font-bold">{userLocation}</span>.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 bg-[#F7F7F7] dark:bg-black rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                        <button
                          type="button"
                          onClick={() => setSelectedTrack("Men")}
                          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                            selectedTrack === "Men"
                              ? "bg-[#E53935] text-white shadow-xs"
                              : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                          }`}
                        >
                          Men Track
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTrack("Women")}
                          className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                            selectedTrack === "Women"
                              ? "bg-rose-600 text-white shadow-xs"
                              : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                          }`}
                        >
                          Women Track
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsWorkoutExecutionMode(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start Workout</span>
                      </button>
                      <button 
                        onClick={() => toggleCheck(`c${activeChallenge.id}_workout_complete`)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                          progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted
                            ? "bg-emerald-600 text-white shadow-md"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-neutral-200"
                        }`}
                      >
                        {progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted ? "Daily Workout Done ✓" : "Mark Workout Done"}
                      </button>
                    </div>
                  </div>

                  {/* Personalize 7-Day Weekly Schedule */}
                  <MemberScheduleCustomizer
                    programName="Lifestyle Fitness Academy"
                    weeklySchedule={memberState.weeklySchedule}
                    enrollment={memberState.enrollment}
                    saving={savingPreferences}
                    externalOpenTrigger={customizerOpenTrigger}
                    onSavePreferences={saveWeeklySchedulePreferences}
                  />
                    </>
                  )}

                  {(() => {
                    const academyDays = getDynamicWorkoutProgram(activeChallenge.title, userLevel, userLocation, selectedTrack.toLowerCase());
                    const safeDayIdx = Math.min(selectedAcademyDayIdx, Math.max(0, academyDays.length - 1));
                    const dayProg = academyDays[safeDayIdx];
                    if (!dayProg) return null;

                    const activeSourceExercises =
                      resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
                        ? resolvedSchedule.workoutExercises.map((ex, idx) => ({
                            id: ex.id || `lfa-custom-${activeChallenge.id}-day-${safeDayIdx}-${idx}`,
                            exerciseId: (ex as any).exerciseId || ex.id,
                            name: ex.name,
                            reps: ex.reps || "3 sets of 12",
                            rest: ex.rest || "60 seconds",
                            coaching: ex.instructions || "Execute with deliberate tempo and strict postural alignment.",
                            formInstructions: sanitizeFormInstructions((ex as any).formInstructions),
                            gifUrl: ex.mediaUrl || ""
                          }))
                        : dayProg.exercises;

                    const playerExercises: SequentialWorkoutExercise[] = activeSourceExercises.map((ex, exIdx) => ({
                      id: ex.id || `lfa-${activeChallenge.id}-day-${safeDayIdx}-ex-${exIdx}`,
                      name: getMatchedExerciseName(ex.name),
                      reps: ex.reps,
                      rest: ex.rest,
                      instructions: ex.coaching,
                      formInstructions: resolveExerciseFormInstructions(
                        {
                          id: ex.exerciseId || ex.id,
                          exerciseId: ex.exerciseId,
                          name: getMatchedExerciseName(ex.name),
                          exerciseName: ex.name,
                          formInstructions: ex.formInstructions
                        },
                        exercises
                      ),
                      mediaUrl: ex.gifUrl
                    }));

                    return (
                      <div className="space-y-5">
                        {/* Training Day Selector */}
                        {!showAcademyExecutionMode && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                          <span className="text-xs font-mono font-bold text-[#9A7B1C] dark:text-[#D4AF37] uppercase">
                            {resolvedSchedule.weekdayLabel} · Day {safeDayIdx + 1} of {academyDays.length}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedAcademyDayIdx(Math.max(0, safeDayIdx - 1))}
                              disabled={safeDayIdx <= 0}
                              className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 text-xs font-bold uppercase disabled:opacity-40 cursor-pointer touch-manipulation"
                            >
                              ← Prev Day
                            </button>
                          </div>
                        </div>
                        )}

                        {resolvedSchedule.isUnassigned ? (
                          <UnassignedDayCard
                            programName="Lifestyle Fitness Academy"
                            dayNumber={resolvedSchedule.dayNumber}
                            totalDays={90}
                            weekdayLabel={resolvedSchedule.weekdayLabel}
                            dateKey={resolvedSchedule.dateKey}
                            nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                            nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                            onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
                          />
                        ) : resolvedSchedule.isRestDay ? (
                          <RestDayCard
                            programId="lifestyle_academy"
                            programName="Lifestyle Fitness Academy"
                            dayNumber={resolvedSchedule.dayNumber}
                            totalDays={90}
                            weekdayLabel={resolvedSchedule.weekdayLabel}
                            dateKey={resolvedSchedule.dateKey}
                            restNotes={resolvedSchedule.notes}
                            nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                            nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                            isCompleted={Boolean(progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted)}
                            onComplete={() => toggleCheck(`c${activeChallenge.id}_workout_complete`)}
                          />
                        ) : resolvedSchedule.isCardioOnly ? (
                          <CardioDayCard
                            programId="lifestyle_academy"
                            programName="Lifestyle Fitness Academy"
                            dayNumber={resolvedSchedule.dayNumber}
                            totalDays={90}
                            distanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
                            notes={resolvedSchedule.cardioPlan?.notes || resolvedSchedule.notes}
                            isCompleted={Boolean(progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted)}
                            onComplete={() => toggleCheck(`c${activeChallenge.id}_workout_complete`)}
                          />
                        ) : (
                          <div className={showAcademyExecutionMode ? "space-y-4" : "p-3.5 sm:p-6 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-left space-y-4"}>
                            {!showAcademyExecutionMode && (
                              <>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-[#E53935]" />
                                <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white">
                                  {resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : dayProg.day}
                                </h4>
                              </div>
                              <span className="text-[10px] font-mono font-bold text-[#9A7B1C] dark:text-[#D4AF37] uppercase">
                                {resolvedSchedule.weekdayLabel} • {resolvedSchedule.dateKey}
                              </span>
                            </div>

                            <div className="space-y-1 text-xs text-[#444444] dark:text-neutral-300 font-semibold">
                              <span className="block text-[9px] uppercase font-bold text-[#666666] dark:text-neutral-400">DYNAMIC WARM-UP</span>
                              <p>{dayProg.warmUp}</p>
                            </div>

                            <div className="h-px bg-[#E5E5E5] dark:bg-neutral-800" />
                              </>
                            )}

                            <div className="space-y-3">
                              {!showAcademyExecutionMode && (
                                <span className="block text-[9px] uppercase font-bold text-[#666666] dark:text-neutral-400">MAIN EXERCISES</span>
                              )}
                              {playerExercises.length === 0 ? (
                                <div className="p-5 rounded-xl bg-white dark:bg-black border border-dashed border-[#D4D4D4] dark:border-neutral-700 text-center text-xs text-[#555555] dark:text-neutral-400 font-medium">
                                  No workouts currently assigned to this routine. Drills added by the admin in the dashboard will appear here.
                                </div>
                              ) : showAcademyExecutionMode ? (
                                <div id="academy-gif-player-stage" className="scroll-mt-20">
                                  <SequentialWorkoutPlayer
                                    workoutKey={`lfa-${activeChallenge.id}-day-${safeDayIdx}-${userLevel}-${userLocation}-${selectedTrack}`}
                                    workoutTitle={resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : dayProg.day}
                                    subtitle={`${selectedTrack} Track • ${userLevel} • ${userLocation}`}
                                    dayNumber={resolvedSchedule.dayNumber}
                                    onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                                    backToChallengeLabel="Back to Academy Course"
                                    phaseLabel={`Module ${activeChallenge.id} · ${activeChallenge.title}`}
                                    dayLabel={`Day ${safeDayIdx + 1} of ${academyDays.length}`}
                                    workoutFocus={resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : dayProg.day}
                                    nextWorkoutLabel={
                                      safeDayIdx + 1 < academyDays.length
                                        ? `Day ${safeDayIdx + 2} of ${academyDays.length}`
                                        : undefined
                                    }
                                    exercises={playerExercises}
                                    caloriesBurned={350}
                                    exercisesCompletedCount={playerExercises.length}
                                    streakCount={Math.max(1, streak)}
                                    onCompleteWorkout={(meta) => {
                                      if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                                        return;
                                      }
                                      setIsWorkoutExecutionMode(false);
                                      toggleCheck(`c${activeChallenge.id}_workout_complete`, true);
                                    }}
                                    completeWorkoutLabel="Mark Workout Done"
                                    isWorkoutCompleted={Boolean(progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted)}
                                    onReturnToSummary={() => {
                                      setIsWorkoutExecutionMode(false);
                                      window.scrollTo({ top: 0, behavior: "smooth" });
                                    }}
                                  />
                                </div>
                              ) : resolvedSchedule.isCombined ? (
                                <CardioDayCard
                                  programId="lifestyle_academy"
                                  programName="Lifestyle Fitness Academy"
                                  dayNumber={resolvedSchedule.dayNumber}
                                  totalDays={academyDays.length}
                                  mode="combined"
                                  cardioDone={combinedCardioDone}
                                  onFinishCardio={markCombinedCardioDone}
                                  onStartWorkout={() => {
                                    setIsWorkoutExecutionMode(true);
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                  startWorkoutLabel="Start Workout"
                                />
                              ) : (
                                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                  <div className="space-y-1 min-w-0">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                                      Day {safeDayIdx + 1} of {academyDays.length} · {resolvedSchedule.weekdayLabel}
                                    </p>
                                    <p className="text-sm font-black text-[var(--fg)]">
                                      {playerExercises.length} {playerExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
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
                                    <span>{progress[`c${activeChallenge.id}_workout_complete`] || isDayCompleted ? "Replay Workout" : "Start Workout"}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {!showAcademyExecutionMode && (
                              <>
                            <div className="h-px bg-[#E5E5E5] dark:bg-neutral-800" />

                            <div className="text-xs text-[#444444] dark:text-neutral-300 font-semibold">
                              <span className="block text-[9px] uppercase font-bold text-[#666666] dark:text-neutral-400">ACTIVE COOL-DOWN</span>
                              <p>{dayProg.coolDown}</p>
                            </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                </div>
              )}

              {/* Tab 4: Habits checklist */}
              {activeTab === "habits" && (
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-[2rem] p-6 sm:p-8 space-y-6 text-left shadow-xs dark:shadow-none">
                  
                  <div className="border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
                    <h3 className="text-xl font-black uppercase text-[#171717] dark:text-white flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                      DAILY LIFESTYLE HABITS TRACKER
                    </h3>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">Check off your habits daily to earn consistency achievements & build high-performance wellness.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    
                    {/* Habit card 1: Walking after meals */}
                    <div 
                      onClick={() => toggleCheck(`c${activeChallenge.id}_habit_walk_after_meals`)}
                      className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                        progress[`c${activeChallenge.id}_habit_walk_after_meals`]
                          ? "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/60 text-[#171717] dark:text-white"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#1E1E24] border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="space-y-1">
                          <span className="text-[8px] font-black uppercase text-[#E53935]">LIFESTYLE HUB</span>
                          <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white">Walk 15 Minutes After Meals</h4>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 font-semibold leading-relaxed">
                            Complete a continuous low-impact stroll after lunch or dinner to reduce blood sugar spikes by 22%.
                          </p>
                        </div>
                        <div className={`p-1.5 rounded-full shrink-0 ${progress[`c${activeChallenge.id}_habit_walk_after_meals`] ? "bg-emerald-500 text-white" : "bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-700 text-neutral-400 dark:text-neutral-500"}`}>
                          <Check className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    {/* Habit card 2: Daily Hydration */}
                    <div 
                      onClick={() => toggleCheck(`c${activeChallenge.id}_habit_hydration`)}
                      className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                        progress[`c${activeChallenge.id}_habit_hydration`]
                          ? "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/60 text-[#171717] dark:text-white"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#1E1E24] border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="space-y-1">
                          <span className="text-[8px] font-black uppercase text-sky-600 dark:text-sky-400">HYDRATION SCORE</span>
                          <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white">Meet Water Volume ({activeChallenge.habits.hydrationOz} oz)</h4>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 font-semibold leading-relaxed">
                            {activeChallenge.habits.nutritionTip}
                          </p>
                        </div>
                        <div className={`p-1.5 rounded-full shrink-0 ${progress[`c${activeChallenge.id}_habit_hydration`] ? "bg-emerald-500 text-white" : "bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-700 text-neutral-400 dark:text-neutral-500"}`}>
                          <Check className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    {/* Habit card 3: Sleep Recommendation */}
                    <div 
                      onClick={() => toggleCheck(`c${activeChallenge.id}_habit_sleep`)}
                      className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                        progress[`c${activeChallenge.id}_habit_sleep`]
                          ? "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/60 text-[#171717] dark:text-white"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#1E1E24] border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="space-y-1">
                          <span className="text-[8px] font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37]">SLEEP REST</span>
                          <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white">Sleep Goal ({activeChallenge.habits.sleepHours} Hours)</h4>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 font-semibold leading-relaxed">
                            {activeChallenge.habits.recoveryTip}
                          </p>
                        </div>
                        <div className={`p-1.5 rounded-full shrink-0 ${progress[`c${activeChallenge.id}_habit_sleep`] ? "bg-emerald-500 text-white" : "bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-700 text-neutral-400 dark:text-neutral-500"}`}>
                          <Check className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    {/* Habit card 4: Daily Movement */}
                    <div 
                      onClick={() => toggleCheck(`c${activeChallenge.id}_habit_movement_reminder`)}
                      className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                        progress[`c${activeChallenge.id}_habit_movement_reminder`]
                          ? "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/60 text-[#171717] dark:text-white"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-[#1E1E24] border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="space-y-1">
                          <span className="text-[8px] font-black uppercase text-purple-600 dark:text-purple-400">RECOVERY ADVOCATE</span>
                          <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white">Daily Active Movement Break</h4>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 font-semibold leading-relaxed">
                            Stand up, roll back your shoulders, and complete 2 minutes of active chest extensions.
                          </p>
                        </div>
                        <div className={`p-1.5 rounded-full shrink-0 ${progress[`c${activeChallenge.id}_habit_movement_reminder`] ? "bg-emerald-500 text-white" : "bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-700 text-neutral-400 dark:text-neutral-500"}`}>
                          <Check className="w-4 h-4" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <button
                      onClick={() => {
                        toggleCheck(`c${activeChallenge.id}_habits_complete`);
                        setActiveChallengeId(null);
                      }}
                      className="w-full min-h-[48px] py-4 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm uppercase tracking-wider rounded-2xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Complete Entire Challenge Course & Earn Academy Badge</span>
                      <CheckCircle2 className="w-5 h-5" />
                    </button>
                  </div>

                </div>
              )}

            </div>

            {/* RIGHT SIDEBAR 1 COL: PROGRESS AND COACH REVIEWS */}
            {!showAcademyExecutionMode && (
            <div className="space-y-6 w-full min-w-0">
              
              {/* BRANDED EMAIL DISPATCHER CONSOLE */}
              <div className="bg-white dark:bg-[#121216] text-[#171717] dark:text-white rounded-3xl p-4 sm:p-6 text-left border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-xl relative overflow-hidden w-full max-w-full">
                <div className="absolute top-0 right-0 w-20 h-20 bg-[#E53935]/10 rounded-full filter blur-lg pointer-events-none" />
                
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Mail className="w-5 h-5 text-[#E53935] shrink-0" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                      Coach Action Plan Dispatcher
                    </h4>
                  </div>
                  
                  <p className="text-[11px] text-[#555555] dark:text-neutral-400 font-semibold leading-relaxed">
                    Have Coach Alex send a customized action plan, stretching guides, daily habits checklist, and an official progress appreciation directly to your inbox.
                  </p>

                  <div className="space-y-2">
                    {user?.email ? (
                      <div className="p-3 bg-[#F7F7F7] dark:bg-black rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-xs text-left">
                        <span className="block text-[9px] text-[#666666] dark:text-neutral-400 font-bold uppercase tracking-wider">ATHLETE RECIPIENT</span>
                        <span className="font-mono text-[#171717] dark:text-neutral-200 font-semibold break-all">{user.email}</span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <label className="block text-[9px] text-[#666666] dark:text-neutral-400 font-bold uppercase tracking-wider">ENTER RECIPIENT EMAIL</label>
                        <input
                          type="email"
                          placeholder="your.email@example.com"
                          value={customEmail}
                          onChange={(e) => setCustomEmail(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 bg-[#F7F7F7] dark:bg-black border border-[#E5E5E5] dark:border-neutral-800 rounded-xl text-xs text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] placeholder-neutral-400 dark:placeholder-neutral-600 transition"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => handleSendEmailTrigger(activeChallenge)}
                    disabled={isSendingEmail}
                    className="w-full min-h-[44px] py-3 bg-[#E53935] hover:bg-[#C62828] disabled:bg-neutral-300 dark:disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-sans font-black text-[11px] uppercase rounded-xl tracking-wider transition duration-150 inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                  >
                    {isSendingEmail ? (
                      <>
                        <span className="animate-pulse">DISPATCHING PLAN...</span>
                      </>
                    ) : (
                      <>
                        <span>EMAIL ME MY PLAN</span>
                        <Send className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>

                  {/* Feedback Status */}
                  {emailStatus && (
                    <motion.div
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`p-3 rounded-xl border text-[11px] font-bold ${
                        emailStatus.success 
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-left" 
                          : "bg-[#E53935]/10 border-[#E53935]/30 text-[#C62828] dark:text-[#FF8A80] text-left"
                      }`}
                    >
                      {emailStatus.message}
                    </motion.div>
                  )}
                </div>
              </div>

              {/* Course Progress Breakdown */}
              <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 text-left space-y-4 shadow-xs dark:shadow-none">
                <h4 className="text-xs font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37] tracking-wider">Course Progression Checklist</h4>
                
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <input 
                      type="checkbox" 
                      id="prog_science" 
                      checked={progress[`c${activeChallenge.id}_science_complete`] || false}
                      onChange={() => toggleCheck(`c${activeChallenge.id}_science_complete`)}
                      className="rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-[#E53935] focus:ring-[#E53935] h-4 w-4"
                    />
                    <label htmlFor="prog_science" className="text-xs font-bold text-[#222222] dark:text-neutral-200 uppercase cursor-pointer">
                      Read scientific explanation
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input 
                      type="checkbox" 
                      id="prog_stretch" 
                      checked={progress[`c${activeChallenge.id}_stretching_complete`] || false}
                      onChange={() => toggleCheck(`c${activeChallenge.id}_stretching_complete`)}
                      className="rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-[#E53935] focus:ring-[#E53935] h-4 w-4"
                    />
                    <label htmlFor="prog_stretch" className="text-xs font-bold text-[#222222] dark:text-neutral-200 uppercase cursor-pointer">
                      Completed Daily Stretching
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input 
                      type="checkbox" 
                      id="prog_workout" 
                      checked={progress[`c${activeChallenge.id}_workout_complete`] || false}
                      onChange={() => toggleCheck(`c${activeChallenge.id}_workout_complete`)}
                      className="rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-[#E53935] focus:ring-[#E53935] h-4 w-4"
                    />
                    <label htmlFor="prog_workout" className="text-xs font-bold text-[#222222] dark:text-neutral-200 uppercase cursor-pointer">
                      Completed Daily Workout
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input 
                      type="checkbox" 
                      id="prog_walk" 
                      checked={progress[`c${activeChallenge.id}_habit_walk_after_meals`] || false}
                      onChange={() => toggleCheck(`c${activeChallenge.id}_habit_walk_after_meals`)}
                      className="rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-[#E53935] focus:ring-[#E53935] h-4 w-4"
                    />
                    <label htmlFor="prog_walk" className="text-xs font-bold text-[#222222] dark:text-neutral-200 uppercase cursor-pointer">
                      Strolled 15m after major meal
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <input 
                      type="checkbox" 
                      id="prog_water" 
                      checked={progress[`c${activeChallenge.id}_habit_hydration`] || false}
                      onChange={() => toggleCheck(`c${activeChallenge.id}_habit_hydration`)}
                      className="rounded border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-[#E53935] focus:ring-[#E53935] h-4 w-4"
                    />
                    <label htmlFor="prog_water" className="text-xs font-bold text-[#222222] dark:text-neutral-200 uppercase cursor-pointer">
                      Met daily hydration volume
                    </label>
                  </div>
                </div>

                <div className="h-px bg-[#E5E5E5] dark:bg-neutral-800" />

                <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/30 flex items-start gap-2 text-xs text-[#444444] dark:text-neutral-300 font-semibold leading-relaxed">
                  <Coffee className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0 mt-0.5" />
                  <p>Check off milestones above or inside tabs. Your consistency streak goes up with every checked habit!</p>
                </div>
              </div>

              {/* Achievements Box */}
              <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 text-left space-y-4 shadow-xs dark:shadow-none">
                <h4 className="text-xs font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37] tracking-wider">Unlocked Achievements</h4>
                
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-[#D4AF37]/15 text-[#9A7B1C] dark:text-[#D4AF37] border border-[#D4AF37]/30">
                      <Trophy className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block text-xs font-black uppercase text-[#171717] dark:text-white leading-none">POSTURE ROOKIE</span>
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-medium">Completed first desk-body corrective slide.</span>
                    </div>
                  </div>

                  {streak >= 3 && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30">
                        <Flame className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="block text-xs font-black uppercase text-[#171717] dark:text-white leading-none">HABIT FLAME</span>
                        <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-medium">Logged a streak of 3 active daily habits.</span>
                      </div>
                    </div>
                  )}

                  {totalTasksCompleted >= 5 && (
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                        <Award className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="block text-xs font-black uppercase text-[#171717] dark:text-white leading-none">LIFESTYLE SCHOLAR</span>
                        <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-medium">Completed 5 educational actions inside the academy.</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

            </div>
            )}

          </div>

        </div>
      )}

      {/* Celebratory Workout Completion Modal */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => setCelebrationModalData(null)}
          programId="programs_academy"
          programName="Programs & Academy (Daily Physique Splits)"
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCount}
          onContinue={() => {
            setCelebrationModalData(null);
            setActiveTab("habits");
          }}
        />
      )}
    </div>
  );
}
