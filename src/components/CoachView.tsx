import React, { useState, useRef, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { Sparkles, Send, Trash2, ShieldAlert, Cpu, Heart, CheckCircle2, Flame, Clock, BookOpen, Info, Apple, Award, Image as ImageIcon, Download, Trash, Check, Loader2, RefreshCw, Palette, Layers, HelpCircle, ArrowLeft } from "lucide-react";
import { collection, getDocs, query, where, doc } from "firebase/firestore";
import { db, isMockFirebase, auth, safeFirestoreAddDoc, safeFirestoreDeleteDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid, handleFirestoreError, OperationType } from "../lib/firebase";
import PageHero from "./PageHero";
import WorkoutVisual from "./WorkoutVisual";
import PremiumPaywall from "./PremiumPaywall";
import { lazyWithRetry } from "../utils/lazyWithRetry";
const AiCoachChatPanel = lazyWithRetry(() => import("./nutrition/AiCoachChatPanel"), "AiCoachChatPanel");
const LifestyleHabitsCard = lazyWithRetry(() => import("./nutrition/LifestyleHabitsCard"), "LifestyleHabitsCard");
import type { InjuryMemoryState } from "./coach/InjuryMemoryConsentCard";
import { bodyNeeds, loadDailyCheckIn, type DailyCheckInSnapshot } from "../utils/bodyNeedsEngine";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import { triggerAppBack } from "../utils/backNavigation";
import { buildAiCoachUserContext, type CardioLogLite, type CoachMealCardWidget, type CoachProgramCardWidget } from "../utils/aiCoachContextBuilder";
import { recordPlanChangeNotice } from "../services/planChangeService";
import {
  getLocalDateKey,
  loadNutritionEntriesRange,
  saveNutritionEntry,
  type NutritionEntry,
} from "../services/nutritionService";
import { buildClientTimeContextPayload, resolveUserTimeZone } from "../services/dateTimeService";
import AiCoachSummaryReportCard from "./coach/AiCoachSummaryReportCard";

interface InspirationItem {
  id: string;
  imageUrl: string;
  prompt: string;
  aspectRatio: string;
  createdAt: string;
}

export default function CoachView() {
  const {
    user,
    setView,
    chatMessages,
    exercises,
    activityLogs,
    weightLogs,
    vitalsLogs,
    programProgress,
    activeProgramId,
    updateWaterIntake,
    saveCustomProgram,
  } = useApp();
  const [submitting] = useState(false);
  const [activeTab, setActiveTab] = useState<"chat" | "lifestyle" | "art">("chat");
  const [checkIn, setCheckIn] = useState<DailyCheckInSnapshot | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [injuryMemory, setInjuryMemory] = useState<InjuryMemoryState>({
    enabled: false,
    consentAt: null,
    injuries: [],
  });
  const [todayNutritionEntries, setTodayNutritionEntries] = useState<NutritionEntry[]>([]);
  const [cardioLogs, setCardioLogs] = useState<CardioLogLite[]>([]);

  const coachUid = user?.uid || auth?.currentUser?.uid || "guest";
  const todayKey = getLocalDateKey();

  useEffect(() => {
    let active = true;
    void loadNutritionEntriesRange(coachUid, todayKey, todayKey)
      .then((res) => {
        if (active) setTodayNutritionEntries(res.entries || []);
      })
      .catch(() => {});
    try {
      const savedCardio = localStorage.getItem(`alexfit_cardio_logs_${coachUid}`);
      if (savedCardio) setCardioLogs(JSON.parse(savedCardio));
    } catch {}
    // Still read user's Daily Check-in & Injury Memory from storage so Coach Aura stays calibrated
    try {
      const savedCheckIn = loadDailyCheckIn(user?.uid || coachUid);
      if (savedCheckIn) setCheckIn(savedCheckIn);
    } catch {}
    try {
      const rawInjury = localStorage.getItem(`afh_injury_memory_v1_${coachUid}`);
      if (rawInjury) {
        const parsed = JSON.parse(rawInjury) as InjuryMemoryState;
        if (parsed && typeof parsed === "object") setInjuryMemory(parsed);
      }
    } catch {}
    try {
      const queuedPrompt = sessionStorage.getItem("afh_coach_pending_prompt");
      if (queuedPrompt && queuedPrompt.trim()) {
        sessionStorage.removeItem("afh_coach_pending_prompt");
        setPendingPrompt(queuedPrompt.trim());
        setActiveTab("chat");
      }
    } catch {}
    return () => {
      active = false;
    };
  }, [coachUid, todayKey, user?.uid]);
  
  // Keep position on activeTab change
  
  // Lookup central exercises to retrieve their unique IDs and media
  const ex1 = exercises.find(ex => ex.name.toLowerCase() === "hanging knee-to-chest / leg raises");
  const ex2 = exercises.find(ex => ex.name.toLowerCase() === "high-intensity dumbbell thrusters");
  const ex3 = exercises.find(ex => ex.name.toLowerCase() === "dumbbell renegade rows with push-up");
  const ex4 = exercises.find(ex => ex.name.toLowerCase() === "explosive hip-hinge kettlebell swings");
  
  // Image Generator States
  const [artPrompt, setArtPrompt] = useState("");
  const [selectedRatio, setSelectedRatio] = useState("1:1");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [isPlaceholder, setIsPlaceholder] = useState(false);
  const [savedGallery, setSavedGallery] = useState<InspirationItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [galleryNotice, setGalleryNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmDeleteGalleryId, setConfirmDeleteGalleryId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, submitting]);

  // Load Gallery when Art tab is activated
  useEffect(() => {
    if (activeTab === "art") {
      loadGallery();
    }
  }, [activeTab]);

  const loadGallery = async () => {
    if (!user) return;
    try {
      if (isMockFirebase) {
        const cached = localStorage.getItem(`fit_gallery_${user.uid}`);
        if (cached) {
          try {
            setSavedGallery(JSON.parse(cached));
          } catch (e) {
            setSavedGallery([]);
          }
        }
      } else {
        const authUid = await waitForVerifiedFirebaseUid(user.uid, 2000);
        if (!authUid) return;
        const q = query(
          collection(db, "user_inspirations"),
          where("userId", "==", authUid)
        );
        const snap = await getDocs(q);
        const list: InspirationItem[] = [];
        snap.forEach(doc => {
          list.push({ id: doc.id, ...(doc.data() as any) });
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setSavedGallery(list);
        localStorage.setItem(`fit_gallery_${authUid}`, JSON.stringify(list));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "user_inspirations");
    }
  };

  const handleGenerateArt = async () => {
    if (!artPrompt.trim()) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedImage(null);

    try {
      const token = await auth?.currentUser?.getIdToken();
      const tz = resolveUserTimeZone(user?.timeZone);
      const response = await fetch("/api/gemini/generate-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-User-Timezone": tz,
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          prompt: artPrompt,
          aspectRatio: selectedRatio,
          clientTimeContext: buildClientTimeContextPayload(tz)
        })
      });

      let data;
      try {
        data = await response.json();
      } catch (e) {
        data = { success: false, error: "Malformed server response" };
      }

      if (!response.ok) {
        throw new Error(data?.error || `Server returned status code ${response.status}`);
      }

      if (data.success && data.imageUrl) {
        setGeneratedImage(data.imageUrl);
        setIsPlaceholder(!!data.isPlaceholder);
      } else {
        throw new Error(data.error || "No image data was generated. Please try again.");
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "An unexpected error occurred during poster compilation.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveToGallery = async () => {
    if (!generatedImage || !user || isSaving) return;
    setIsSaving(true);
    try {
      const payload = {
        userId: user.uid,
        imageUrl: generatedImage,
        prompt: artPrompt,
        aspectRatio: selectedRatio,
        createdAt: new Date().toISOString()
      };

      const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
      if (!authUid) {
        const nextList = [ { id: Math.random().toString(36).substring(7), ...payload }, ...savedGallery ];
        setSavedGallery(nextList);
        localStorage.setItem(`fit_gallery_${user.uid}`, JSON.stringify(nextList));
      } else {
        const addedId = await safeFirestoreAddDoc(collection(db, "user_inspirations"), payload);
        const newItem = { id: addedId || `insp_${Date.now()}`, ...payload };
        setSavedGallery(prev => [newItem, ...prev]);
        localStorage.setItem(`fit_gallery_${user.uid}`, JSON.stringify([newItem, ...savedGallery]));
      }
      setGalleryNotice({ type: "success", text: "Poster saved successfully to your Inspiration Desk!" });
      setTimeout(() => setGalleryNotice(null), 4000);
    } catch (err) {
      console.error(err);
      setGalleryNotice({ type: "error", text: "Failed to save poster to cloud. Please try again." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteFromGallery = async (id: string) => {
    if (!user) return;
    try {
      const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
      if (!authUid) {
        const nextList = savedGallery.filter(item => item.id !== id);
        setSavedGallery(nextList);
        localStorage.setItem(`fit_gallery_${user.uid}`, JSON.stringify(nextList));
      } else {
        await safeFirestoreDeleteDoc(doc(db, "user_inspirations", id));
        setSavedGallery(prev => prev.filter(item => item.id !== id));
        const nextList = savedGallery.filter(item => item.id !== id);
        localStorage.setItem(`fit_gallery_${user.uid}`, JSON.stringify(nextList));
      }
      setConfirmDeleteGalleryId(null);
      setGalleryNotice({ type: "success", text: "Inspiration removed from board." });
      setTimeout(() => setGalleryNotice(null), 3000);
    } catch (err) {
      console.error(err);
      setGalleryNotice({ type: "error", text: "Failed to delete the specified inspiration item." });
    }
  };

  const handleDownloadImage = (url: string, pName: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = `AlexFitnessHub_${pName.substring(0, 15).replace(/\s+/g, "_")}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Warm-up & Lifestyle Hub preserved alongside 24/7 AI Nutrition & Fitness Coach

  const isPremium = hasPaidAccess(user);

  // 1. PREMIUM COACH PAYWALL BLOCK
  if (!isPremium) {
    return (
      <PremiumPaywall
        title="Unlock 24/7 AI Nutrition & Fitness Coach"
        subtitle="Get real-time answers tailored to your body metrics, country, budget, allergies, and active workout split."
        badge="Premium AI Coaching"
        benefits={[
          "Personalized daily meals built around foods in your country and budget",
          "Instant allergy & food dislike swaps",
          "Sugar craving solutions & recovery strategies",
          "Workout modifications tailored to your equipment and goals"
        ]}
        disclaimer="Educational guidance, not medical advice."
        onSubscribe={() => redirectToUpgradePricing("24/7 AI Nutrition & Fitness Coach", setView)}
        onMaybeLater={() => triggerAppBack()}
      />
    );
  }

  // 2. FULL-SCREEN COACH AURA CHAT (occupies one full mobile screen; secondary cards live in Progress & Profile)
  if (activeTab === "chat") {
    const recentSessions = Array.isArray(activityLogs) ? Math.min(14, activityLogs.length) : 0;
    const bodyInput = {
      sessionsLast7Days: recentSessions,
      checkIn,
      loggedDaysWindow: 7,
    };
    const computed = bodyNeeds(bodyInput);
    const fullCoachContext = buildAiCoachUserContext({
      user,
      activeProgramId,
      programProgress,
      activityLogs,
      weightLogs,
      vitalsLogs,
      nutritionEntries: todayNutritionEntries,
      cardioLogs,
      checkIn,
      injuryNotes: injuryMemory.enabled ? injuryMemory.injuries : [],
      todayDateKey: todayKey,
    });

    const handleCoachLogMeal = async (meal: CoachMealCardWidget) => {
      const saved = await saveNutritionEntry(coachUid, {
        type: "food",
        date: todayKey,
        mealSlot: meal.mealSlot || "Lunch",
        mealName: meal.dishName,
        calories: meal.calories,
        proteinG: meal.proteinG,
        carbsG: meal.carbsG,
        fatG: meal.fatG,
        notes: "Logged from AI Coach",
      });
      setTodayNutritionEntries((prev) => [saved.entry, ...prev]);
    };

    const handleCoachAddWater = async (amountMl = 250) => {
      const saved = await saveNutritionEntry(coachUid, {
        type: "water",
        date: todayKey,
        waterMl: amountMl,
        notes: "Logged from AI Coach snapshot",
      });
      setTodayNutritionEntries((prev) => [saved.entry, ...prev]);
      try {
        await updateWaterIntake?.(amountMl);
      } catch {}
    };

    const handleCoachSaveProgram = async (prog: CoachProgramCardWidget) => {
      const daysRecord: Record<string, any[]> = {};
      prog.days.forEach((d) => {
        daysRecord[d.day] = d.exercises.map((ex, idx) => ({
          id: `coach_ex_${Date.now()}_${idx}`,
          name: ex.name,
          sets: ex.sets,
          reps: ex.reps,
          notes: d.focus,
        }));
      });
      const newProg = {
        id: `coach_prog_${Date.now()}`,
        userId: user?.uid || coachUid,
        name: prog.title,
        description: `${prog.goal} · ${prog.level} · ${prog.daysPerWeek} days/wk (${prog.durationWeeks} weeks)`,
        days: daysRecord,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (saveCustomProgram) {
        await saveCustomProgram(newProg as any);
      }
      await recordPlanChangeNotice({
        userId: user?.uid || coachUid,
        title: "New AI Coach Program Created",
        whatChanged: `Saved "${prog.title}" (${prog.daysPerWeek} days/week, ${prog.durationWeeks} weeks).`,
        why: prog.why || `Built by Coach Aura for your ${prog.goal.toLowerCase()} goal and synced profile.`,
        source: "coach_ai",
      });
    };

    return (
      <div className="fixed inset-0 z-30 w-full h-[100dvh] bg-[var(--bg)] flex flex-col overflow-hidden">
        <React.Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-6 text-xs font-bold text-[var(--fg-muted)]">
              Loading AI Coach…
            </div>
          }
        >
          <AiCoachChatPanel
            uid={coachUid}
            user={user}
            fullScreen
            onBack={() => triggerAppBack()}
            onSwitchTab={(t) => setActiveTab(t)}
            coachContext={fullCoachContext}
            nutritionEntries={todayNutritionEntries}
            bodyNeedsContext={computed.hasEnoughData ? computed.summaryContext : undefined}
            injuryContext={
              injuryMemory.enabled && injuryMemory.injuries.length > 0
                ? `Areas to be cautious with: ${injuryMemory.injuries.join(", ")}`
                : undefined
            }
            pendingPrompt={pendingPrompt}
            onPendingPromptConsumed={() => setPendingPrompt(null)}
            onRequireUpgrade={() => redirectToUpgradePricing("24/7 AI Nutrition & Fitness Coach", setView)}
            onLogMeal={handleCoachLogMeal}
            onAddWater={handleCoachAddWater}
            onSaveProgram={handleCoachSaveProgram}
            onOpenSettings={() => setView("settings")}
            onOpenWorkout={(viewName) => setView(viewName || "challenges")}
          />
        </React.Suspense>
      </div>
    );
  }

  // 3. SECONDARY COACH HUBS (Lifestyle Hub & AI Art Lab) with quick return to full-screen Coach Aura
  return (
    <div className="w-full min-h-screen max-w-none px-4 sm:px-8 py-4 sm:py-8 flex flex-col justify-between font-sans bg-[#F8F9FA] dark:bg-[#121212]">
      <div className="flex items-center justify-between gap-2 mb-3 pt-[env(safe-area-inset-top,0px)]">
        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Coach Aura</span>
        </button>
      </div>

      {/* Top Coach Ribbon */}
      <PageHero
        title="24/7 AI Nutrition & Fitness Coach"
        subtitle="Personal Dietitian & Kinesiology Core"
        description="Get instant food swaps, country-budget meal adjustments, sugar-craving help, and workout modifications calibrated to your exact profile."
        imageUrl="https://images.ctfassets.net/qw8ps43tg2ux/1LPfI8kPATAzojZMBalhli/7dbdddba786444110a762b75977a8fd8/how-it-works-issa-certified-personal-trainer.webp?fm=webp&w=1440&q=75"
        category="AI COGNITIVE COACH"
      />

      {/* Tab switcher */}
      <div className="flex border-b border-[#E5E5E5] dark:border-[#303030] mt-4 mb-2 shrink-0 overflow-x-auto">
        <button
          onClick={() => setActiveTab("chat")}
          className="flex-1 py-3 px-2 text-center text-xs font-bold uppercase tracking-wider transition-all border-b-2 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap border-transparent text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
        >
          <Cpu className="w-4 h-4 text-[#D4AF37]" />
          Coach Aura Chat
        </button>
        <button
          onClick={() => setActiveTab("lifestyle")}
          className={`flex-1 py-3 px-2 text-center text-xs font-bold uppercase tracking-wider transition-all border-b-2 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "lifestyle"
              ? "border-[#E10600] text-[#E10600] dark:text-white"
              : "border-transparent text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
          }`}
        >
          <Flame className="w-4 h-4 text-[#E10600]" />
          Belly Fat Burn &amp; Lifestyle Hub
        </button>
        <button
          onClick={() => setActiveTab("art")}
          className={`flex-1 py-3 px-2 text-center text-xs font-bold uppercase tracking-wider transition-all border-b-2 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "art"
              ? "border-[#E10600] text-[#E10600] dark:text-white"
              : "border-transparent text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
          }`}
        >
          <ImageIcon className="w-4 h-4 text-[#E10600]" />
          AI Athlete Art &amp; Poster Lab
        </button>
      </div>

      {/* CONTENT AREA: Tab Conditional Rendering */}
      {activeTab === "lifestyle" && (
        <div className="flex-1 overflow-y-auto my-4 py-4 space-y-8 px-1 scrollbar-thin text-left">
          <AiCoachSummaryReportCard userDisplayName={user?.displayName || user?.username} />
          <React.Suspense fallback={<div className="h-32 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />}>
            <LifestyleHabitsCard
              uid={user?.uid}
              user={user}
              onAskCoach={(prompt) => {
                setPendingPrompt(prompt);
                setActiveTab("chat");
              }}
            />
          </React.Suspense>

          {/* HEADER HERO CARD */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-10">
              <Award className="w-24 h-24 text-[#D4AF37]" />
            </div>
            <div className="max-w-2xl">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#9A7812] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2.5 py-1 rounded-full font-mono">
                Premium Elite Guide
              </span>
              <h2 className="text-2xl font-black text-[#171717] dark:text-white uppercase tracking-tight mt-3 mb-2">
                The Ultimate Visceral Belly Fat Oxidation & Stay-Fit Blueprint
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] leading-relaxed font-sans">
                Visceral abdominal fat is metabolically active and directly tied to cortisol (stress) and sleep cycles. Under this premium lifestyle guidelines, daily chronobiology routine, and highly specialized core-activation compound exercises, you can accelerate fat lipolysis and maintain peak fitness.
              </p>
            </div>
          </div>

          {/* SECTION 1: LIFESTYLE GUIDELINES */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E5E5] dark:border-[#303030] pb-2">
              <Heart className="w-5 h-5 text-[#E10600]" />
              <h3 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-wider font-sans">
                I. Premium Lifestyle Guidelines
              </h3>
            </div>
            
            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] text-xs font-black font-mono">Pillar A</span>
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">Sleep Optimization (Hormone Synergy)</h4>
                </div>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                  Deep restorative sleep (specifically stage 3 & 4 non-REM sleep) lowers systemic insulin resistance and regulates ghrelin and leptin (hunger hormones). <strong className="text-[#171717] dark:text-white">Target: 7.5 to 8.5 hours of uninterrupted sleep.</strong> Turn off all digital screens at least 90 minutes before sleep to facilitate melatonin secretion.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] text-xs font-black font-mono">Pillar B</span>
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">Hydration Lipolysis Command</h4>
                </div>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                  Water is a critical substrate in beta-oxidation (the biochemical process of breaking down fats). Drinking cold water stimulates mild thermogenesis. <strong className="text-[#171717] dark:text-white">Target: 3.5 to 4.5 liters daily.</strong> Drink 500ml immediately upon waking and another 500ml 30 minutes before any resistance training.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] text-xs font-black font-mono">Pillar C</span>
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">Cortisol Suppression & Breathing</h4>
                </div>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                  High stress hormones (cortisol) signal the body to specifically store visceral fat in the lower abdomen as an emergency reserve. <strong className="text-[#171717] dark:text-white">Target: 10 minutes of daily mindfulness nasal box-breathing.</strong> Inhale for 4 seconds, hold for 4 seconds, exhale for 4 seconds, hold for 4 seconds to trigger parasympathetic calming.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] text-xs font-black font-mono">Pillar D</span>
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wider">Nutritional Caloric Deficit Threshold</h4>
                </div>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                  Maintain a clean caloric deficit of 15% (approximately 300 to 500 calories below maintenance) focusing on high-density protein (2.0g per kilogram of lean body mass) and high-fiber cruciferous vegetables. Eliminate all refined sugars, alcohol, and hydrogenated oils which directly trigger liver and visceral inflammation.
                </p>
              </div>
            </div>
          </div>

          {/* SECTION 2: DAILY ROUTINE (CHRONOBIOLOGY) */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E5E5] dark:border-[#303030] pb-2">
              <Clock className="w-5 h-5 text-[#D4AF37]" />
              <h3 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-wider font-sans">
                II. Daily Chronobiology Fat-Burn Routine
              </h3>
            </div>

            <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-2xl sm:rounded-3xl overflow-hidden bg-white dark:bg-[#1C1C1C] shadow-xs">
              <div className="hidden sm:grid sm:grid-cols-3 bg-[#E10600] text-white p-3 text-xs font-black uppercase tracking-wider text-center">
                <div>Time Block</div>
                <div>Protocol Activity</div>
                <div>Metabolic Purpose & Impact</div>
              </div>
              <div className="divide-y divide-[#E5E5E5] dark:divide-[#303030] text-xs text-[#171717] dark:text-neutral-200">
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">06:30 AM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Fasted Hydration & Active Mobilization</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">Squeeze fresh lemon into 500ml of room-temp water. Perform 10 mins of full-body mobility stretches to activate systemic blood circulation.</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">07:00 AM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Fasted Incline Walking / LISS Cardio</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">30-40 minutes of incline treadmill walk (12% incline, 3.0 mph). Fasted LISS prioritizes lipid oxidation as glycogen levels are low.</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">08:30 AM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Low-Glycemic High-Protein Breakfast</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">3 whole eggs scrambled with spinach, 1/2 sliced avocado, and a handful of blackberries. Keeps insulin flat while fueling thermic effect of food (TEF).</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">12:30 PM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">High-Density Fibrous Carbs Lunch</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">200g grilled chicken breast or baked salmon, 80g quinoa, steamed broccoli and asparagus. Asparagus acts as a natural diuretic.</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">04:30 PM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Metabolic Resistance Protocol</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">Execute the 4 belly fat exercises detailed below. Focus on explosive compound movements to trigger a high 24-hour afterburn (EPOC effect).</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">07:00 PM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Anti-Inflammatory Dinner</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">Baked cod or lean sirloin, a massive green salad massaged with extra virgin olive oil, and steamed asparagus. Asparagus stabilizes renal filtration.</div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 p-3 text-left sm:text-center items-start sm:items-center gap-1 sm:gap-0">
                  <div className="font-bold font-mono text-[#B58F1D] dark:text-[#F4D06F]">09:30 PM</div>
                  <div className="font-semibold text-[#171717] dark:text-white">Wind-Down Breathing & Screen Lock</div>
                  <div className="text-[#666666] dark:text-[#BDBDBD] text-[11px] leading-relaxed">Shut down electronic devices. Drink chamomile tea or take magnesium bisglycinate. Perform 5 minutes of box breathing to lower sleep-onset cortisol.</div>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: EXERCISE ROUTINES (4 SPECIALLY TARGETED CORE AND METABOLIC BURNERS) */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E5E5] dark:border-[#303030] pb-2">
              <Flame className="w-5 h-5 text-[#E10600]" />
              <h3 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-wider font-sans">
                III. Specialized Belly Fat Burning Exercise Routine
              </h3>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              
              {/* Exercise 1 */}
              <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 bg-white dark:bg-[#1C1C1C] space-y-4 relative overflow-hidden flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex justify-between items-start">
                    <span className="bg-[#E10600] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">EXERCISE 1</span>
                    <span className="text-[10px] font-mono text-[#B58F1D] dark:text-[#F4D06F] font-bold">4 Sets x 15 Reps</span>
                  </div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-tight">Hanging Knee-to-Chest / Leg Raises</h4>
                  
                  <div className="w-full rounded-2xl border border-[#E5E5E5] dark:border-[#303030] relative bg-[#F7F7F7] dark:bg-[#111] shadow-xs overflow-hidden">
                    <WorkoutVisual 
                      exerciseId={ex1?.id} 
                      exerciseName="Hanging Knee-to-Chest / Leg Raises" 
                      isCard={true} 
                      className="w-full"
                    />
                  </div>
                  
                  <div className="space-y-1.5 text-xs text-[#666666] dark:text-[#BDBDBD] pt-1">
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Starting Position:</strong> Hang fully extended from a stable pull-up bar using an overhand grip, shoulders active (scapula depressed), feet together.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Movement Execution:</strong> Exhale forcefully, contract your deep transverse abdominis, and raise your knees to chest height (or legs parallel). Squeeze for 1 second at the peak, then slowly lower your legs over 2 seconds. Do not swing or use momentum.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Why it Burns Belly Fat:</strong> Targets the entire lower rectus abdominis wall and internal obliques. Squeezing at the top promotes deep abdominal muscle thickness, compressing the core.</p>
                  </div>
                </div>
                <div className="bg-[#E10600]/10 p-2.5 rounded-xl border border-[#E10600]/20 text-[10px] text-[#171717] dark:text-neutral-200 font-sans italic">
                  <strong className="text-[#B58F1D] dark:text-[#F4D06F]">Coach Tip:</strong> Initiate the movement by tucking your pelvis upward first, rather than just pulling with your hip flexors.
                </div>
              </div>

              {/* Exercise 2 */}
              <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 bg-white dark:bg-[#1C1C1C] space-y-4 relative overflow-hidden flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex justify-between items-start">
                    <span className="bg-[#E10600] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">EXERCISE 2</span>
                    <span className="text-[10px] font-mono text-[#B58F1D] dark:text-[#F4D06F] font-bold">4 Sets x 12 Reps</span>
                  </div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-tight">High-Intensity Dumbbell Thrusters</h4>
                  
                  <div className="w-full rounded-2xl border border-[#E5E5E5] dark:border-[#303030] relative bg-[#F7F7F7] dark:bg-[#111] shadow-xs overflow-hidden">
                    <WorkoutVisual 
                      exerciseId={ex2?.id} 
                      exerciseName="High-Intensity Dumbbell Thrusters" 
                      isCard={true} 
                      className="w-full"
                    />
                  </div>
                  
                  <div className="space-y-1.5 text-xs text-[#666666] dark:text-[#BDBDBD] pt-1">
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Starting Position:</strong> Stand with feet shoulder-width, toes flared slightly out. Hold two dumbbells at shoulder level with a neutral grip.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Movement Execution:</strong> Inhale and sit back into a deep squat, keeping elbows high and core fully locked. Explode upward using leg power, using that momentum to press the dumbbells fully overhead. Lower dumbbells to shoulders and repeat immediately.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Why it Burns Belly Fat:</strong> The ultimate full-body metabolic driver. Activating legs, core, back, and shoulders simultaneously demands enormous glycogen storage, generating a massive metabolic deficit.</p>
                  </div>
                </div>
                <div className="bg-[#E10600]/10 p-2.5 rounded-xl border border-[#E10600]/20 text-[10px] text-[#171717] dark:text-neutral-200 font-sans italic">
                  <strong className="text-[#B58F1D] dark:text-[#F4D06F]">Coach Tip:</strong> Keep your heels glued to the ground and drive your hips forward violently to launch the weights overhead.
                </div>
              </div>

              {/* Exercise 3 */}
              <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 bg-white dark:bg-[#1C1C1C] space-y-4 relative overflow-hidden flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex justify-between items-start">
                    <span className="bg-[#E10600] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">EXERCISE 3</span>
                    <span className="text-[10px] font-mono text-[#B58F1D] dark:text-[#F4D06F] font-bold">3 Sets x 8 Reps/Side</span>
                  </div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-tight">Dumbbell Renegade Rows with Push-Up</h4>
                  
                  <div className="w-full rounded-2xl border border-[#E5E5E5] dark:border-[#303030] relative bg-[#F7F7F7] dark:bg-[#111] shadow-xs overflow-hidden">
                    <WorkoutVisual 
                      exerciseId={ex3?.id} 
                      exerciseName="Dumbbell Renegade Rows with Push-Up" 
                      isCard={true} 
                      className="w-full"
                    />
                  </div>
                  
                  <div className="space-y-1.5 text-xs text-[#666666] dark:text-[#BDBDBD] pt-1">
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Starting Position:</strong> High plank position with hands clutching two hexagonal dumbbells directly beneath your shoulders. Feet wider than hips for stability.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Movement Execution:</strong> Perform a strict push-up. At the top, pull your right elbow back to row the dumbbell to your hip, maintaining dead-flat hips. Lower it, and perform a row on the left side. That is one complete rep.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Why it Burns Belly Fat:</strong> Combines heavy chest, back, and arm kinesis with an extreme anti-rotational core hold. The core must contract maximum force to prevent the hips from swaying during row transitions.</p>
                  </div>
                </div>
                <div className="bg-[#E10600]/10 p-2.5 rounded-xl border border-[#E10600]/20 text-[10px] text-[#171717] dark:text-neutral-200 font-sans italic">
                  <strong className="text-[#B58F1D] dark:text-[#F4D06F]">Coach Tip:</strong> Spread your feet wider to prevent your pelvis from tipping or twisting during the rows.
                </div>
              </div>

              {/* Exercise 4 */}
              <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 bg-white dark:bg-[#1C1C1C] space-y-4 relative overflow-hidden flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex justify-between items-start">
                    <span className="bg-[#E10600] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">EXERCISE 4</span>
                    <span className="text-[10px] font-mono text-[#B58F1D] dark:text-[#F4D06F] font-bold">4 Sets x 20 Reps</span>
                  </div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white uppercase tracking-tight">Explosive Hip-Hinge Kettlebell Swings</h4>
                  
                  <div className="w-full rounded-2xl border border-[#E5E5E5] dark:border-[#303030] relative bg-[#F7F7F7] dark:bg-[#111] shadow-xs overflow-hidden">
                    <WorkoutVisual 
                      exerciseId={ex4?.id} 
                      exerciseName="Explosive Hip-Hinge Kettlebell Swings" 
                      isCard={true} 
                      className="w-full"
                    />
                  </div>
                  
                  <div className="space-y-1.5 text-xs text-[#666666] dark:text-[#BDBDBD] pt-1">
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Starting Position:</strong> Stand with feet slightly wider than shoulder-width. Place a kettlebell or heavy dumbbell about 12 inches in front of you. Hinge hips backwards.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Movement Execution:</strong> Grab the weight, pull it back between your legs to load your hamstrings. Snap your hips forward violently, squeezing your glutes and locking your core, which drives the kettlebell to chest height. Let it swing back under control, hinge and repeat.</p>
                    <p className="text-[11px]"><strong className="text-[#171717] dark:text-white">Why it Burns Belly Fat:</strong> Combines powerful posterior-chain strength with highly intensive cardiorespiratory output. Triggers intense lipid oxidation and stabilizes core bracing.</p>
                  </div>
                </div>
                <div className="bg-[#E10600]/10 p-2.5 rounded-xl border border-[#E10600]/20 text-[10px] text-[#171717] dark:text-neutral-200 font-sans italic">
                  <strong className="text-[#B58F1D] dark:text-[#F4D06F]">Coach Tip:</strong> The swing is a hinge, NOT a squat. Your torso should stay straight, folding back from your hips.
                </div>
              </div>

            </div>
          </div>

        </div>
      )}

      {/* Full-screen chat tab is returned early above for true 100dvh mobile layout */}

      {activeTab === "art" && (
        <div className="flex-1 overflow-y-auto my-4 py-4 space-y-8 px-1 text-left scrollbar-thin">
          
          {/* HEADER ART INTRO */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] shadow-md relative overflow-hidden">
            <div className="absolute top-0 right-0 p-4 opacity-5">
              <ImageIcon className="w-32 h-32 text-[#171717] dark:text-white" />
            </div>
            <div className="max-w-2xl">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#9A7812] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2.5 py-1 rounded-full font-mono">
                Premium Visual Studio
              </span>
              <h2 className="text-2xl font-black uppercase tracking-tight mt-3 mb-2 font-sans">
                AI Athlete Art & Poster Lab
              </h2>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] leading-relaxed font-sans">
                Bring your fitness aspirations to life visually. Design personalized workout wall-charts, hyper-detailed muscle diagrams, diet prep guides, or motivational athletic wallpapers. Specially optimized for high-definition studio formats.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT INPUT CONTROLLER PANEL */}
            <div className="lg:col-span-5 space-y-6">
              
              {/* Prompt Box */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-[#E10600]" />
                  1. Craft Your Prompt
                </h3>
                
                {/* Text Area */}
                <textarea
                  rows={4}
                  value={artPrompt}
                  onChange={(e) => setArtPrompt(e.target.value)}
                  placeholder="Describe your perfect poster. E.g., 'An elegant athlete performing handstand push-ups under neon red lighting on a concrete fitness studio floor, cinematic 8k quality...'"
                  disabled={isGenerating}
                  className="w-full text-xs text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-[#E10600] focus:border-[#E10600] bg-[#F7F7F7] dark:bg-[#141414] placeholder:text-[#666666] dark:placeholder:text-neutral-500 resize-none disabled:opacity-50"
                />

                {/* Quick Presets */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono font-bold text-[#666666] dark:text-[#BDBDBD] uppercase tracking-wider block">Quick Design Presets:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { title: "Industrial Lift", text: "Hyperrealistic muscular athlete lift posing in a dark industrial gym with red neon accents, heavy shadows, cinematic dramatic lighting, 8k resolution" },
                      { title: "Yoga Sunrise", text: "Elegant fitness coach doing yoga pose on a seaside balcony at sunrise, soft golden hour lighting, lens flare, pastel serene tones" },
                      { title: "Keto Prep Art", text: "Modern aesthetic overhead food photography of a healthy fitness meal prep container containing avocado, grilled sliced salmon, green asparagus, and wild rice, colorful vibrant lighting" },
                      { title: "Motivation Wall", text: "Retro style boxing gym motivational poster with distressed textures, a sketch of a barbell, and bold high-contrast text reading 'NO SHORTCUTS, ONLY SWEAT'" }
                    ].map((preset) => (
                      <button
                        key={preset.title}
                        onClick={() => setArtPrompt(preset.text)}
                        disabled={isGenerating}
                        className="text-[10px] bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] text-[#171717] dark:text-neutral-300 px-2.5 py-1 rounded-lg transition font-sans cursor-pointer disabled:opacity-50 font-semibold"
                      >
                        {preset.title}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Aspect Ratio Selector */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#E10600]" />
                  2. Select Frame Aspect Ratio
                </h3>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: "1:1", label: "1:1 Square", desc: "Profile Avatar" },
                    { value: "2:3", label: "2:3 Portrait", desc: "Phone Wallpaper" },
                    { value: "3:2", label: "3:2 Landscape", desc: "Slide / Card" },
                    { value: "3:4", label: "3:4 Portrait", desc: "Classic Poster" },
                    { value: "4:3", label: "4:3 Standard", desc: "Thumbnail" },
                    { value: "9:16", label: "9:16 Vertical", desc: "TikTok / Stories" },
                    { value: "16:9", label: "16:9 Cinema", desc: "Widescreen Cover" },
                    { value: "21:9", label: "21:9 Panoramic", desc: "Ultra-Wide Screen" }
                  ].map((ratio) => (
                    <button
                      key={ratio.value}
                      onClick={() => setSelectedRatio(ratio.value)}
                      disabled={isGenerating}
                      className={`p-3 rounded-xl border text-left transition flex flex-col justify-between cursor-pointer disabled:opacity-50 ${
                        selectedRatio === ratio.value
                          ? "border-[#E10600] bg-[#E10600]/15 text-[#E10600] dark:text-white ring-1 ring-[#E10600]"
                          : "border-[#E5E5E5] dark:border-[#303030] hover:border-neutral-400 bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-neutral-300"
                      }`}
                    >
                      <span className="text-xs font-black tracking-tight">{ratio.label}</span>
                      <span className="text-[9px] text-[#666666] dark:text-neutral-400 font-mono mt-0.5">{ratio.desc}</span>
                    </button>
                  ))}
                </div>

                {errorMsg && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 px-3 py-2 rounded-lg font-mono">
                    {errorMsg}
                  </p>
                )}

                <button
                  onClick={handleGenerateArt}
                  disabled={isGenerating || !artPrompt.trim()}
                  className="w-full py-3 px-4 rounded-xl font-bold bg-[#E10600] hover:bg-[#B80500] text-white disabled:bg-[#E5E5E5] dark:disabled:bg-neutral-800 disabled:text-[#666666] dark:disabled:text-neutral-500 transition flex items-center justify-center gap-2 shadow cursor-pointer text-xs uppercase tracking-wider mt-4"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Weaving Athletic Matrix...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Compile Custom Poster
                    </>
                  )}
                </button>
              </div>

            </div>

            {/* RIGHT PREVIEW & GALLERY AREA */}
            <div className="lg:col-span-7 space-y-6">
              
              {/* Live Canvas Frame */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center justify-between">
                  <span>3. Master Preview Board</span>
                  {isGenerating && (
                    <span className="text-[10px] bg-[#E10600]/20 text-[#E10600] border border-[#E10600]/30 px-2 py-0.5 rounded-full font-mono animate-pulse uppercase">
                      Generating...
                    </span>
                  )}
                </h3>

                <div className="border border-[#E5E5E5] dark:border-[#303030] rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] relative overflow-hidden flex items-center justify-center p-4 min-h-[320px]">
                  
                  {isGenerating ? (
                    <div className="text-center p-6 space-y-4 max-w-sm mx-auto animate-fade-in">
                      <Loader2 className="w-10 h-10 text-[#E10600] animate-spin mx-auto" />
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wide">Designing Your Fitness Masterpiece</h4>
                        <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] italic">"The secret of getting ahead is getting started."</p>
                      </div>
                    </div>
                  ) : generatedImage ? (
                    <div className="w-full space-y-4 animate-fade-in">
                      
                      <div className="relative rounded-xl overflow-hidden shadow-lg border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#111] mx-auto max-w-md transition-all duration-300">
                        <img
                          src={generatedImage}
                          alt="AI generated athletic piece"
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-contain transition-all duration-300 ${
                            selectedRatio === "1:1" ? "aspect-square" :
                            selectedRatio === "2:3" ? "aspect-[2/3]" :
                            selectedRatio === "3:2" ? "aspect-[3/2]" :
                            selectedRatio === "3:4" ? "aspect-[3/4]" :
                            selectedRatio === "4:3" ? "aspect-[4/3]" :
                            selectedRatio === "9:16" ? "aspect-[9/16]" :
                            selectedRatio === "16:9" ? "aspect-[16/9]" :
                            selectedRatio === "21:9" ? "aspect-[21/9]" : "aspect-square"
                          }`}
                        />
                      </div>

                      {isPlaceholder && (
                        <div className="p-3 bg-[#D4AF37]/10 rounded-xl border border-[#D4AF37]/30 text-[10px] text-[#9A7812] dark:text-[#F4D06F] text-center leading-relaxed">
                          Preview mode active. Connect a Gemini API key in environment config for real-time image rendering.
                        </div>
                      )}

                      {/* Controls Row */}
                      <div className="flex gap-2.5">
                        <button
                          onClick={() => handleDownloadImage(generatedImage, artPrompt)}
                          className="flex-1 py-2.5 px-3 rounded-lg bg-white dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer border border-[#E5E5E5] dark:border-[#303030]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download Poster
                        </button>
                        <button
                          onClick={handleSaveToGallery}
                          disabled={isSaving}
                          className="flex-1 py-2.5 px-3 rounded-lg bg-[#E10600] hover:bg-[#B80500] text-white font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Save to Inspiration Desk
                        </button>
                      </div>

                    </div>
                  ) : (
                    <div className="text-center p-8 space-y-3 text-[#666666] dark:text-neutral-400">
                      <ImageIcon className="w-12 h-12 text-[#BDBDBD] dark:text-neutral-600 mx-auto" />
                      <div>
                        <p className="text-xs font-bold text-[#171717] dark:text-neutral-300 uppercase tracking-wider">Canvas Screen Empty</p>
                        <p className="text-[10px] text-[#666666] dark:text-neutral-500 mt-1 max-w-xs mx-auto">
                          Specify a detailed prompt on the left, select your format, and press compile to initiate high-fidelity rendering.
                        </p>
                      </div>
                    </div>
                  )}

                </div>
              </div>

              {/* Saved Gallery Board */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] shadow-sm space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#E10600]" />
                    Inspiration Board ({savedGallery.length})
                  </span>
                  <button
                    onClick={loadGallery}
                    title="Reload Gallery"
                    className="p-1 hover:bg-[#F7F7F7] dark:hover:bg-[#141414] rounded text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </h3>

                {galleryNotice && (
                  <div className={`p-3 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                    galleryNotice.type === "error"
                      ? "bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300"
                      : "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  }`}>
                    <span>{galleryNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setGalleryNotice(null)}
                      className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {savedGallery.length === 0 ? (
                  <div className="border border-dashed border-[#E5E5E5] dark:border-[#303030] rounded-xl p-8 text-center text-[#666666] dark:text-neutral-400 bg-[#F7F7F7] dark:bg-[#141414]/50">
                    <p className="text-xs font-bold text-[#171717] dark:text-white">No saved posters yet</p>
                    <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] mt-1 max-w-xs mx-auto">
                      Any poster you generate and save will be stored safely in your Firestore cloud database for future viewing.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {savedGallery.map((item) => (
                      <div
                        key={item.id}
                        className="group relative border border-[#E5E5E5] dark:border-[#303030] rounded-xl overflow-hidden bg-[#F7F7F7] dark:bg-[#141414] shadow-sm flex flex-col justify-between font-sans"
                      >
                        <div className="relative overflow-hidden bg-white dark:bg-[#111]">
                          {item.imageUrl && item.imageUrl.trim() !== "" ? (
                            <img
                              src={item.imageUrl}
                              alt={item.prompt}
                              referrerPolicy="no-referrer"
                              className={`w-full object-contain group-hover:scale-105 transition duration-300 ${
                                item.aspectRatio === "1:1" ? "aspect-square" :
                                item.aspectRatio === "2:3" ? "aspect-[2/3]" :
                                item.aspectRatio === "3:2" ? "aspect-[3/2]" :
                                item.aspectRatio === "3:4" ? "aspect-[3/4]" :
                                item.aspectRatio === "4:3" ? "aspect-[4/3]" :
                                item.aspectRatio === "9:16" ? "aspect-[9/16]" :
                                item.aspectRatio === "16:9" ? "aspect-[16/9]" :
                                item.aspectRatio === "21:9" ? "aspect-[21/9]" : "aspect-square"
                              }`}
                            />
                          ) : null}
                          <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition duration-200 flex items-center justify-center gap-2">
                            {confirmDeleteGalleryId === item.id ? (
                              <div className="flex items-center gap-1.5 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] px-2 py-1.5 rounded-lg shadow-md">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteFromGallery(item.id)}
                                  className="px-2 py-0.5 bg-[#E10600] text-white rounded text-[10px] font-bold uppercase cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteGalleryId(null)}
                                  className="px-2 py-0.5 bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-neutral-300 rounded text-[10px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleDownloadImage(item.imageUrl, item.prompt)}
                                  className="p-1.5 bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] rounded-md hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 transition shadow-md cursor-pointer"
                                  title="Download Poster"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteGalleryId(item.id)}
                                  className="p-1.5 bg-white dark:bg-[#1C1C1C] text-[#E10600] border border-[#E5E5E5] dark:border-[#303030] rounded-md hover:bg-[#E10600] hover:text-white transition shadow-md cursor-pointer"
                                  title="Delete from Board"
                                >
                                  <Trash className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Prompt Caption */}
                        <div className="p-2 text-[9px] text-[#666666] dark:text-neutral-300 truncate bg-white dark:bg-[#1C1C1C] border-t border-[#E5E5E5] dark:border-[#303030] font-sans leading-tight">
                          <span className="font-bold uppercase text-[7px] text-[#B58F1D] dark:text-[#F4D06F] tracking-wider block font-mono">{item.aspectRatio} format</span>
                          {item.prompt}
                        </div>

                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>

          </div>

        </div>
      )}

    </div>
  );
}
