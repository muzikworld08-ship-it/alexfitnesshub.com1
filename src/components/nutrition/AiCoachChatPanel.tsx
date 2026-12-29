import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Bot,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Droplets,
  Dumbbell,
  Flame,
  LayoutTemplate,
  Loader2,
  Menu,
  MessageCircle,
  Mic,
  MicOff,
  PanelRight,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  Star,
  Trash2,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import type { UserProfile } from "../../types";
import {
  analyzeMealPhotoWithServer,
  clearCoachMessagesRemote,
  getLocalCoachQuota,
  getLocalDateKey,
  loadCoachMessages,
  resizeImageToJpegBase64,
  saveCoachMessageRecord,
  saveNutritionEntry,
  sendCoachChatMessage,
  type CoachChatMessageRecord,
  type NutritionEntry,
} from "../../services/nutritionService";
import {
  buildAiCoachUserContext,
  formatAiCoachContextSummary,
  getCoachUserStorageKey,
  parseCoachStructuredWidgets,
  type AiCoachUserContextSnapshot,
  type CoachMealCardWidget,
  type CoachProgramCardWidget,
} from "../../utils/aiCoachContextBuilder";
import { recordPlanChangeNotice } from "../../services/planChangeService";
import { InlineToast, triggerRecordHaptic } from "../ui/InteractivePrimitives";

export const COACH_SUGGESTED_PROMPTS = [
  "Swap next meal for my remaining macros",
  "Adapt today's workout for energy & recovery",
  "Build me a 4-day program",
  "Plan my meals today",
];

const PAGE_SIZE = 30;
const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type SidebarMode = "chat" | "meals" | "workouts";

interface ThreadSummary {
  id: string;
  title: string;
  preview: string;
  updatedAt: string;
  messageCount: number;
}

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export interface AiCoachChatPanelProps {
  uid: string;
  user: UserProfile | null;
  bodyNeedsContext?: string;
  injuryContext?: string;
  pendingPrompt?: string | null;
  onPendingPromptConsumed?: () => void;
  onRequireUpgrade?: () => void;
  coachContext?: AiCoachUserContextSnapshot;
  nutritionEntries?: NutritionEntry[];
  onLogMeal?: (meal: CoachMealCardWidget) => Promise<void> | void;
  onAddWater?: (amountMl?: number) => Promise<void> | void;
  onSaveProgram?: (program: CoachProgramCardWidget) => Promise<void> | void;
  onOpenSettings?: () => void;
  onOpenWorkout?: (viewName?: string) => void;
  fullScreen?: boolean;
  onBack?: () => void;
  onSwitchTab?: (tab: "chat" | "lifestyle" | "art") => void;
}

function renderInlineBold(text: string): React.ReactNode {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((seg, i) => {
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return (
        <strong key={i} className="font-bold text-[var(--fg)]">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{seg}</React.Fragment>;
  });
}

function renderMarkdownText(text: string, isUser: boolean): React.ReactNode {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={i} className="h-1.5" />;
    }
    if (trimmed.startsWith("### ") || trimmed.startsWith("#### ")) {
      return (
        <div
          key={i}
          className={`font-black uppercase text-[11px] tracking-wide mt-2 mb-0.5 ${
            isUser ? "text-white" : "text-[var(--primary)]"
          }`}
        >
          {trimmed.replace(/^#{3,4}\s+/, "")}
        </div>
      );
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ") || trimmed.startsWith("• ")) {
      const content = trimmed.replace(/^[-*•]\s+/, "");
      return (
        <div key={i} className="pl-2.5 mt-0.5 flex items-start gap-1.5">
          <span className={isUser ? "text-white/80" : "text-[var(--primary)]"}>•</span>
          <span className="flex-1">{isUser ? content : renderInlineBold(content)}</span>
        </div>
      );
    }
    return (
      <p key={i} className={i > 0 ? "mt-1" : ""}>
        {isUser ? line : renderInlineBold(line)}
      </p>
    );
  });
}

export default function AiCoachChatPanel({
  uid,
  user,
  bodyNeedsContext,
  injuryContext,
  pendingPrompt,
  onPendingPromptConsumed,
  onRequireUpgrade,
  coachContext,
  nutritionEntries = [],
  onLogMeal,
  onAddWater,
  onSaveProgram,
  onOpenSettings,
  onOpenWorkout,
  fullScreen = false,
  onBack,
  onSwitchTab,
}: PropsWithDefaults) {
  const todayKey = getLocalDateKey();
  const [messages, setMessages] = useState<CoachChatMessageRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("default");
  const [threadTitles, setThreadTitles] = useState<Record<string, string>>({
    default: "Daily Check-in",
  });
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>("chat");
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [desktopRightOpen, setDesktopRightOpen] = useState(true);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [takingLong, setTakingLong] = useState(false);
  const [scanningMeal, setScanningMeal] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; retryText?: string } | null>(null);
  const [usedCount, setUsedCount] = useState<number>(() => getLocalCoachQuota(uid, todayKey));
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [starredIds, setStarredIds] = useState<Record<string, boolean>>({});
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, "accepted" | "rejected">>({});
  const [appliedTweaks, setAppliedTweaks] = useState<Record<string, boolean>>({});
  const [savedPrograms, setSavedPrograms] = useState<Record<string, boolean>>({});
  const [loggedMealCards, setLoggedMealCards] = useState<Record<string, boolean>>({});
  const [localAddedWaterMl, setLocalAddedWaterMl] = useState(0);
  const [localAddedFood, setLocalAddedFood] = useState({ kcal: 0, p: 0, c: 0, f: 0 });
  const [loggingWater, setLoggingWater] = useState(false);

  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mealPhotoInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPromptRef = useRef<string>("");
  const recRef = useRef<SpeechRecLike | null>(null);

  const starredKey = getCoachUserStorageKey("afh_coach_starred", uid);
  const decisionsKey = getCoachUserStorageKey("afh_coach_decisions", uid);
  const appliedTweaksKey = getCoachUserStorageKey("afh_coach_tweaks", uid);
  const loggedMealsKey = getCoachUserStorageKey("afh_coach_logged_meals", uid);
  const threadTitlesKey = getCoachUserStorageKey("afh_coach_threads", uid);

  const resolvedContext = useMemo<AiCoachUserContextSnapshot>(() => {
    if (coachContext) return coachContext;
    return buildAiCoachUserContext({
      user,
      nutritionEntries,
      todayDateKey: todayKey,
    });
  }, [coachContext, user, nutritionEntries, todayKey]);

  const contextSummaryForServer = useMemo(
    () => formatAiCoachContextSummary(resolvedContext),
    [resolvedContext]
  );

  // Sync optimistic local additions when parent nutritionEntries update
  useEffect(() => {
    setLocalAddedFood({ kcal: 0, p: 0, c: 0, f: 0 });
    setLocalAddedWaterMl(0);
  }, [nutritionEntries, coachContext?.nutritionInfo?.todayConsumedKcal, coachContext?.nutritionInfo?.todayWaterMl]);

  useEffect(() => {
    try {
      const d = localStorage.getItem(decisionsKey);
      if (d) setDecisions(JSON.parse(d));
    } catch {}
    try {
      const tw = localStorage.getItem(appliedTweaksKey);
      if (tw) setAppliedTweaks(JSON.parse(tw));
    } catch {}
    try {
      const lm = localStorage.getItem(loggedMealsKey);
      if (lm) setLoggedMealCards(JSON.parse(lm));
    } catch {}
    try {
      const tt = localStorage.getItem(threadTitlesKey);
      if (tt) setThreadTitles({ default: "Daily Check-in", ...JSON.parse(tt) });
    } catch {}
  }, [decisionsKey, appliedTweaksKey, loggedMealsKey, threadTitlesKey]);

  useEffect(() => {
    void fetch("/api/health", { method: "GET", cache: "no-store" }).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(starredKey);
      if (raw) setStarredIds(JSON.parse(raw) as Record<string, boolean>);
    } catch {}
  }, [starredKey]);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    setUsedCount(getLocalCoachQuota(uid, todayKey));
    void loadCoachMessages(uid).then((list) => {
      if (!active) return;
      setMessages(list);
      setLoadingHistory(false);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
      if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    };
  }, [uid, todayKey]);

  useEffect(() => {
    if (!showScrollBtn) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, streamingText, showScrollBtn, activeThreadId]);

  const showQuickToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const setSuggestionDecision = (msgId: string, status: "accepted" | "rejected") => {
    setDecisions((prev) => {
      const next = { ...prev, [msgId]: status };
      try {
        localStorage.setItem(decisionsKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    showQuickToast(
      status === "accepted"
        ? "Suggestion accepted — apply actions whenever ready."
        : "Suggestion dismissed."
    );
  };

  const handleApplyWorkoutTweak = (
    msgId: string,
    nextExercise: string,
    replaceExercise?: string,
    cue?: string
  ) => {
    setAppliedTweaks((prev) => {
      const next = { ...prev, [msgId]: true };
      try {
        localStorage.setItem(appliedTweaksKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    void recordPlanChangeNotice({
      userId: uid,
      title: "Workout Plan Adjusted",
      whatChanged: replaceExercise
        ? `Replaced ${replaceExercise} with ${nextExercise}.`
        : `Swapped in ${nextExercise}.`,
      why: cue || "Suggested by Coach Aura to better match your profile, recovery, or equipment.",
      source: "exercise_swap",
    });
    triggerRecordHaptic(15);
    showQuickToast(`Workout tweak saved: ${nextExercise}`);
  };

  const handleSaveProgramFromWidget = async (msgId: string, prog: CoachProgramCardWidget) => {
    if (savedPrograms[msgId]) return;
    try {
      if (onSaveProgram) {
        await onSaveProgram(prog);
      } else {
        await recordPlanChangeNotice({
          userId: uid,
          title: "New AI Coach Program Created",
          whatChanged: `Saved "${prog.title}" (${prog.daysPerWeek} days/wk, ${prog.durationWeeks} weeks).`,
          why: prog.why || `Built by Coach Aura for ${prog.goal}.`,
          source: "coach_ai",
        });
      }
      setSavedPrograms((prev) => ({ ...prev, [msgId]: true }));
      triggerRecordHaptic(20);
      showQuickToast(`Saved "${prog.title}" to My Programs`);
    } catch {
      showQuickToast("Could not save program right now.");
    }
  };

  const handleLogMealFromWidget = async (msgId: string, meal: CoachMealCardWidget) => {
    if (loggedMealCards[msgId]) return;
    try {
      if (onLogMeal) {
        await onLogMeal(meal);
      } else {
        await saveNutritionEntry(uid, {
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
        setLocalAddedFood((prev) => ({
          kcal: prev.kcal + meal.calories,
          p: prev.p + meal.proteinG,
          c: prev.c + meal.carbsG,
          f: prev.f + meal.fatG,
        }));
      }
      setLoggedMealCards((prev) => {
        const next = { ...prev, [msgId]: true };
        try {
          localStorage.setItem(loggedMealsKey, JSON.stringify(next));
        } catch {}
        return next;
      });
      triggerRecordHaptic(18);
      showQuickToast(`Logged ${meal.dishName} (+${meal.calories} kcal)`);
    } catch {
      showQuickToast("Could not log meal right now.");
    }
  };

  const handleQuickAddWater = async () => {
    if (loggingWater) return;
    setLoggingWater(true);
    try {
      if (onAddWater) {
        await onAddWater(250);
      } else {
        await saveNutritionEntry(uid, {
          type: "water",
          date: todayKey,
          waterMl: 250,
          notes: "Logged from AI Coach snapshot",
        });
        setLocalAddedWaterMl((prev) => prev + 250);
      }
      triggerRecordHaptic(12);
      showQuickToast("+250ml water added to today's hydration");
    } catch {
      showQuickToast("Could not log hydration right now.");
    } finally {
      setLoggingWater(false);
    }
  };

  // Derive persisted threads strictly from user's messages + custom thread titles
  const threadsList = useMemo<ThreadSummary[]>(() => {
    const map = new Map<string, ThreadSummary>();
    map.set("default", {
      id: "default",
      title: threadTitles.default || "Daily Check-in",
      preview: resolvedContext.activeProgram
        ? `${resolvedContext.activeProgram.programTitle} · Day ${resolvedContext.activeProgram.currentDay}`
        : "Personal training & nutrition coaching",
      updatedAt: new Date().toISOString(),
      messageCount: 0,
    });

    for (const msg of messages) {
      const tid = msg.threadId || "default";
      const existing = map.get(tid);
      const label = msg.threadTitle || threadTitles[tid] || (tid === "default" ? "Daily Check-in" : "Check-in");
      const previewText = msg.message.replace(/\[WORKOUT_TWEAK\][\s\S]*?\[\/WORKOUT_TWEAK\]/gi, "").replace(/\[MEAL_CARD\][\s\S]*?\[\/MEAL_CARD\]/gi, "").trim().slice(0, 60) || label;
      if (!existing) {
        map.set(tid, {
          id: tid,
          title: label,
          preview: previewText,
          updatedAt: msg.createdAt,
          messageCount: 1,
        });
      } else {
        existing.messageCount += 1;
        existing.preview = previewText;
        existing.updatedAt = msg.createdAt;
        if (msg.threadTitle && tid !== "default") existing.title = msg.threadTitle;
      }
    }

    // Ensure any newly created active thread without messages is still shown in sidebar
    if (!map.has(activeThreadId)) {
      map.set(activeThreadId, {
        id: activeThreadId,
        title: threadTitles[activeThreadId] || "New Check-in",
        preview: "Ready to start",
        updatedAt: new Date().toISOString(),
        messageCount: 0,
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.id === activeThreadId) return -1;
      if (b.id === activeThreadId) return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [messages, threadTitles, activeThreadId, resolvedContext.activeProgram]);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    const partial = streamingText.trim();
    if (partial) {
      const partialMsg: CoachChatMessageRecord = {
        id: `coach_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: "assistant",
        message: partial,
        createdAt: new Date().toISOString(),
        threadId: activeThreadId,
        threadTitle: threadTitles[activeThreadId],
      };
      setMessages((prev) => [...prev, partialMsg]);
      void saveCoachMessageRecord(uid, partialMsg);
    }
    setStreamingText("");
    setTakingLong(false);
    setSending(false);
  };

  const sendMessageText = async (
    rawText: string,
    skipUserAppend = false,
    overrideThreadId?: string,
    overrideThreadTitle?: string
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    const targetThreadId = overrideThreadId || activeThreadId;
    const targetThreadTitle =
      overrideThreadTitle ||
      threadTitles[targetThreadId] ||
      (targetThreadId === "default" ? "Daily Check-in" : trimmed.slice(0, 32));

    if (targetThreadId !== "default" && !threadTitles[targetThreadId]) {
      setThreadTitles((prev) => {
        const next = { ...prev, [targetThreadId]: targetThreadTitle };
        try {
          localStorage.setItem(threadTitlesKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    }

    lastPromptRef.current = trimmed;
    setErrorState(null);
    setStreamingText("");
    setTakingLong(false);
    setSending(true);
    setSidebarMode("chat");

    const threadHistoryBefore = messages.filter(
      (m) => (m.threadId || "default") === targetThreadId
    );
    let baseHistory = threadHistoryBefore;

    if (!skipUserAppend) {
      const userMsg: CoachChatMessageRecord = {
        id: `coach_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        message: trimmed,
        createdAt: new Date().toISOString(),
        threadId: targetThreadId,
        threadTitle: targetThreadTitle,
      };
      baseHistory = [...threadHistoryBefore, userMsg];
      setMessages((prev) => [...prev, userMsg]);
      void saveCoachMessageRecord(uid, userMsg);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    slowTimerRef.current = setTimeout(() => {
      setTakingLong(true);
    }, 8000);

    const contextExtras: string[] = [];
    if (bodyNeedsContext && baseHistory.length <= 2) {
      contextExtras.push(`[BODY NEEDS SUMMARY]\n${bodyNeedsContext}`);
    }
    if (injuryContext) {
      contextExtras.push(`[CONSENTED INJURY MEMORY — never diagnose; advise healthcare evaluation for pain]\n${injuryContext}`);
    }
    const fullContextSummary = [contextSummaryForServer, ...contextExtras]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 2400);

    let gotFirstToken = false;
    const res = await sendCoachChatMessage({
      uid,
      message: trimmed,
      history: baseHistory.slice(-8),
      userProfile: user ? { ...user } : null,
      coachContextSummary: fullContextSummary,
      dateKey: todayKey,
      signal: controller.signal,
      onDelta: (_delta, full) => {
        if (!gotFirstToken) {
          gotFirstToken = true;
          setTakingLong(false);
          if (slowTimerRef.current) {
            clearTimeout(slowTimerRef.current);
            slowTimerRef.current = null;
          }
        }
        setStreamingText(full);
      },
    });

    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    abortRef.current = null;

    if (typeof res.used === "number") {
      setUsedCount(res.used);
    }

    if (res.aborted) {
      setSending(false);
      setStreamingText("");
      setTakingLong(false);
      return;
    }

    if (res.premiumRequired) {
      setSending(false);
      setStreamingText("");
      setTakingLong(false);
      if (onRequireUpgrade) onRequireUpgrade();
      setErrorState({ message: res.error || "Active Premium subscription required." });
      return;
    }

    if (!res.ok || !res.reply) {
      setSending(false);
      setStreamingText("");
      setTakingLong(false);
      setErrorState({
        message: res.error || "Could not get a response from the coach.",
        retryText: res.limitReached ? undefined : trimmed,
      });
      return;
    }

    const aiMsg: CoachChatMessageRecord = {
      id: `coach_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: "assistant",
      message: res.reply,
      createdAt: new Date().toISOString(),
      threadId: targetThreadId,
      threadTitle: targetThreadTitle,
    };
    setStreamingText("");
    setTakingLong(false);
    setMessages((prev) => [...prev, aiMsg]);
    void saveCoachMessageRecord(uid, aiMsg);
    setSending(false);
  };

  useEffect(() => {
    if (pendingPrompt && !sending) {
      const p = pendingPrompt;
      onPendingPromptConsumed?.();
      void sendMessageText(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const startNewThread = (initialTitle?: string, initialPrompt?: string) => {
    const newId = `thread_${Date.now()}`;
    const title = initialTitle || "New Check-in";
    setThreadTitles((prev) => {
      const next = { ...prev, [newId]: title };
      try {
        localStorage.setItem(threadTitlesKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    setActiveThreadId(newId);
    setSidebarMode("chat");
    setMobileLeftOpen(false);
    setErrorState(null);
    if (initialPrompt) {
      void sendMessageText(initialPrompt, false, newId, title);
    } else {
      showQuickToast("Started a new check-in thread");
    }
  };

  const handleMealPhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || scanningMeal || sending) return;
    setScanningMeal(true);
    setErrorState(null);
    try {
      const resized = await resizeImageToJpegBase64(file, 720, 150 * 1024);
      const analysis = await analyzeMealPhotoWithServer({
        imageBase64: resized.base64,
        notes: "Analyze meal photo inside AI Coach",
      });
      if (!analysis.ok || !analysis.result) {
        if (analysis.error?.toLowerCase().includes("premium") && onRequireUpgrade) {
          onRequireUpgrade();
        }
        showQuickToast(analysis.error || "Could not analyze photo right now.");
        setScanningMeal(false);
        return;
      }
      const r = analysis.result;
      const photoSummary = `I scanned a meal photo: ${r.mealName} (~${r.calories} kcal, ${r.proteinG}g protein, ${r.carbsG}g carbs, ${r.fatG}g fats). Does this fit my remaining targets today?`;
      const assistantCardMsg: CoachChatMessageRecord = {
        id: `coach_scan_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        role: "assistant",
        createdAt: new Date().toISOString(),
        threadId: activeThreadId,
        threadTitle: threadTitles[activeThreadId],
        message: `Estimated macros from your meal photo (**${Math.round((r.confidence || 0.75) * 100)}% confidence**):\n[MEAL_CARD]${JSON.stringify({
          dishName: r.mealName,
          subtitle: `Scanned photo • ${(r.ingredients || []).slice(0, 3).join(", ") || "Whole food estimate"}`,
          calories: r.calories,
          proteinG: r.proteinG,
          carbsG: r.carbsG,
          fatG: r.fatG,
          mealSlot: "Lunch",
        })}[/MEAL_CARD]`,
      };
      setMessages((prev) => [...prev, assistantCardMsg]);
      void saveCoachMessageRecord(uid, assistantCardMsg);
      setInputText(photoSummary);
      showQuickToast(`Meal analyzed: ${r.mealName}`);
    } catch {
      showQuickToast("Unable to process that photo. Please try another image.");
    } finally {
      setScanningMeal(false);
    }
  };

  const insertAdaptiveTemplate = () => {
    const mins = resolvedContext.onboarding.sessionLength || "30 minutes";
    const eq = resolvedContext.onboarding.noEquipment
      ? "bodyweight only"
      : resolvedContext.onboarding.equipment.length > 0
        ? resolvedContext.onboarding.equipment.slice(0, 3).join(", ")
        : resolvedContext.onboarding.trainingLocation === "Gym"
          ? "gym equipment"
          : "bodyweight / home equipment";
    const prog = resolvedContext.activeProgram
      ? ` for Day ${resolvedContext.activeProgram.currentDay} of ${resolvedContext.activeProgram.programTitle}`
      : "";
    setInputText(`I have ${mins} and ${eq} today — can you adapt my workout${prog}?`);
    textareaRef.current?.focus();
  };

  const toggleStar = (id: string) => {
    setStarredIds((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next[id]) delete next[id];
      try {
        localStorage.setItem(starredKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    triggerRecordHaptic(12);
    setSelectedMsgId(null);
  };

  const handleCopy = (msg: string) => {
    navigator.clipboard?.writeText(msg).catch(() => {});
    showQuickToast("Copied message");
    setSelectedMsgId(null);
  };

  const handleDeleteLocal = (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    setSelectedMsgId(null);
    showQuickToast("Message removed from view");
  };

  const toggleMic = () => {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecLike }).webkitSpeechRecognition;
    if (!SpeechCtor) {
      showQuickToast("Voice input isn't supported in this browser");
      return;
    }
    try {
      const rec = new SpeechCtor();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || "";
        if (transcript) setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      showQuickToast("Microphone unavailable");
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || sending) return;
    const text = inputText;
    setInputText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    void sendMessageText(text);
  };

  const handleClearThread = async () => {
    stopGeneration();
    setMessages((prev) => prev.filter((m) => (m.threadId || "default") !== activeThreadId));
    setErrorState(null);
    await clearCoachMessagesRemote(uid, activeThreadId);
    showQuickToast("Conversation cleared");
  };

  const remaining = Math.max(0, 40 - usedCount);

  const threadMessages = useMemo(
    () => messages.filter((m) => (m.threadId || "default") === activeThreadId),
    [messages, activeThreadId]
  );

  const displayedMessages = useMemo(() => {
    const base = showStarredOnly
      ? threadMessages.filter((m) => starredIds[m.id])
      : threadMessages;
    return base.slice(-visibleCount);
  }, [threadMessages, showStarredOnly, starredIds, visibleCount]);

  const hasOlder = !showStarredOnly && threadMessages.length > visibleCount;

  // Snapshot live metrics (strictly grounded in user logs + safe optimistic delta)
  const snapCalorieTarget = resolvedContext.nutritionInfo.calorieTarget;
  const snapCalConsumed = resolvedContext.nutritionInfo.todayConsumedKcal + localAddedFood.kcal;
  const snapCalRemaining =
    snapCalorieTarget !== null ? Math.max(0, snapCalorieTarget - snapCalConsumed) : null;
  const snapCalPct =
    snapCalorieTarget && snapCalorieTarget > 0
      ? Math.min(1, snapCalConsumed / snapCalorieTarget)
      : 0;
  const snapRingOffset = RING_CIRCUMFERENCE * (1 - snapCalPct);

  const snapProt = resolvedContext.nutritionInfo.todayProteinG + localAddedFood.p;
  const snapCarb = resolvedContext.nutritionInfo.todayCarbsG + localAddedFood.c;
  const snapFat = resolvedContext.nutritionInfo.todayFatG + localAddedFood.f;
  const snapProtGoal = resolvedContext.nutritionInfo.proteinTargetG;
  const snapCarbGoal = resolvedContext.nutritionInfo.carbsTargetG;
  const snapFatGoal = resolvedContext.nutritionInfo.fatTargetG;

  const snapWaterMl = resolvedContext.nutritionInfo.todayWaterMl + localAddedWaterMl;
  const snapWaterGoalMl = resolvedContext.nutritionInfo.waterTargetMl || 2500;
  const snapWaterPct = Math.min(100, Math.round((snapWaterMl / snapWaterGoalMl) * 100));

  const todayFoods = useMemo(
    () =>
      (nutritionEntries || []).filter(
        (e) => e.type === "food" && (!e.date || e.date === todayKey)
      ),
    [nutritionEntries, todayKey]
  );

  const renderLeftSidebarContent = () => (
    <div className="flex flex-col h-full bg-[var(--surface)] text-[var(--fg)]">
      {/* Brand Header */}
      <div className="px-4 py-3.5 border-b border-[var(--line)] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#171717] to-[#E10600] flex items-center justify-center shadow-xs shrink-0">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-black tracking-tight text-[var(--fg)] leading-none truncate">
              Coach Aura
            </p>
            <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
              24/7 Live Sync
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileLeftOpen(false)}
          aria-label="Close coach sidebar"
          className="lg:hidden p-1.5 rounded-lg text-[var(--fg-muted)] hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 3-Mode Switcher Pills (Chat | Meal Log | Workouts) */}
      <div className="px-3.5 pt-3.5 pb-2">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
          {(
            [
              { id: "chat", label: "Chat" },
              { id: "meals", label: "Meal Log" },
              { id: "workouts", label: "Workouts" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSidebarMode(m.id);
                setMobileLeftOpen(false);
              }}
              className={`text-[11px] py-1.5 px-1.5 rounded-lg transition cursor-pointer ${
                sidebarMode === m.id
                  ? "bg-[var(--surface)] text-[var(--fg)] font-black shadow-xs border border-[var(--line)]"
                  : "text-[var(--fg-muted)] font-semibold hover:text-[var(--fg)]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* New Check-in */}
      <div className="px-3.5 py-2">
        <button
          type="button"
          onClick={() => startNewThread()}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 bg-[var(--primary)] hover:opacity-95 text-white text-xs font-black uppercase tracking-wider rounded-xl transition shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Check-in</span>
        </button>
      </div>

      {/* Persisted Threads */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1">
        <p className="px-2 pb-1 text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
          Recent Threads
        </p>
        {threadsList.map((thread) => {
          const isCurrent = thread.id === activeThreadId;
          return (
            <button
              key={thread.id}
              type="button"
              onClick={() => {
                setActiveThreadId(thread.id);
                setSidebarMode("chat");
                setMobileLeftOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 rounded-xl flex items-start gap-2.5 transition cursor-pointer border ${
                isCurrent
                  ? "bg-[#E10600]/10 border-[#E10600]/35 text-[var(--fg)]"
                  : "border-transparent hover:bg-[var(--surface-2)] text-[var(--fg-muted)]"
              }`}
            >
              <MessageCircle
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isCurrent ? "text-[var(--primary)]" : "text-[var(--fg-muted)]"
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--fg)] truncate">{thread.title}</p>
                <p className="text-[11px] text-[var(--fg-muted)] truncate mt-0.5">
                  {thread.preview}
                </p>
              </div>
            </button>
          );
        })}

        <div className="pt-3 space-y-1">
          <p className="px-2 pb-1 text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
            Guided Topics
          </p>
          {[
            {
              title: "Post-Workout Fueling",
              icon: Utensils,
              prompt:
                "Suggest a budget-friendly post-workout meal based on my calorie targets and remaining macros today.",
            },
            {
              title: "Weekly Progress Check",
              icon: Activity,
              prompt:
                "Review my workouts, streak, active program day, and weight records honestly—what should I focus on this week?",
            },
          ].map((topic) => {
            const IconComp = topic.icon;
            return (
              <button
                key={topic.title}
                type="button"
                onClick={() => startNewThread(topic.title, topic.prompt)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--surface-2)] text-[var(--fg)] flex items-center gap-2.5 transition cursor-pointer"
              >
                <IconComp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="text-xs font-semibold truncate">{topic.title}</span>
              </button>
            );
          })}
        </div>
        {onSwitchTab && (
          <div className="pt-3 space-y-1">
            <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              More Hubs
            </p>
            <button
              type="button"
              onClick={() => {
                setMobileLeftOpen(false);
                onSwitchTab("lifestyle");
              }}
              className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--surface-2)] text-[var(--fg)] flex items-center gap-2.5 transition cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
              <span className="text-xs font-semibold truncate">Lifestyle Hub</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileLeftOpen(false);
                onSwitchTab("art");
              }}
              className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--surface-2)] text-[var(--fg)] flex items-center gap-2.5 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span className="text-xs font-semibold truncate">AI Art &amp; Poster Lab</span>
            </button>
          </div>
        )}
      </div>

      {/* User Profile Mini-Card */}
      <div className="p-3 border-t border-[var(--line)]">
        <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
          <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-black text-xs flex items-center justify-center shrink-0">
            {resolvedContext.profile.initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[var(--fg)] truncate">
              {resolvedContext.profile.displayName}
            </p>
            <p className="text-[11px] text-[var(--fg-muted)] truncate">
              {resolvedContext.fitnessGoals.primaryGoal || "Personal Training"}
              {snapCalorieTarget ? ` · ${snapCalorieTarget.toLocaleString()} kcal` : ""}
            </p>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open profile and nutrition settings"
              className="p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface)] cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const renderRightSnapshotContent = () => (
    <div className="flex flex-col h-full bg-[var(--surface)] text-[var(--fg)]">
      <div className="px-4 py-3.5 border-b border-[var(--line)] flex items-center justify-between sticky top-0 bg-[var(--surface)] z-10">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-[var(--fg)] truncate">Today's Snapshot</h3>
          <p className="text-[11px] text-[var(--fg-muted)] truncate">
            Live sync · {resolvedContext.fitnessGoals.primaryGoal || "Active Athlete"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileRightOpen(false)}
          aria-label="Close snapshot panel"
          className="xl:hidden p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg)] rounded-lg hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 overflow-y-auto">
        {/* Readiness Score (Strict real logs — zero fake percentages) */}
        <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
          <div className="flex items-center gap-2 min-w-0">
            <Zap className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="text-xs font-bold text-[var(--fg)]">Readiness</span>
          </div>
          <span className="text-xs font-black tabular-nums text-emerald-700 dark:text-emerald-300">
            {resolvedContext.progressRecords.latestReadinessPct !== null
              ? `${resolvedContext.progressRecords.latestReadinessPct}%`
              : "No check-in"}
          </span>
        </div>

        {/* SVG Calorie Ring */}
        <div className="flex flex-col items-center justify-center py-1">
          <div className="relative w-36 h-36">
            <svg className="w-full h-full" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="10"
                className="stroke-[var(--line)]"
              />
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke={
                  snapCalorieTarget && snapCalConsumed > snapCalorieTarget
                    ? "#EF4444"
                    : "#10B981"
                }
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={snapRingOffset}
                className="transition-all duration-500 -rotate-90 origin-center"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="text-xl font-black text-[var(--fg)] tracking-tight tabular-nums">
                {snapCalRemaining !== null ? snapCalRemaining.toLocaleString() : snapCalConsumed.toLocaleString()}
              </span>
              <span className="text-[11px] font-bold text-[var(--fg-muted)]">
                {snapCalRemaining !== null ? "kcal left" : "kcal eaten"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 w-full mt-2 pt-2.5 border-t border-[var(--line)] text-center">
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">Consumed</p>
              <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                {snapCalConsumed.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">Daily Goal</p>
              <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                {snapCalorieTarget !== null ? snapCalorieTarget.toLocaleString() : "Not set"}
              </p>
            </div>
          </div>
        </div>

        {/* Macros */}
        <div className="space-y-3 bg-[var(--surface-2)] rounded-2xl p-3.5 border border-[var(--line)]">
          <h4 className="text-[11px] font-black text-[var(--fg)] uppercase tracking-wider">
            Today's Macros
          </h4>
          {[
            { label: "Protein", val: snapProt, goal: snapProtGoal, color: "bg-emerald-500" },
            { label: "Carbs", val: snapCarb, goal: snapCarbGoal, color: "bg-[#E10600]" },
            { label: "Fats", val: snapFat, goal: snapFatGoal, color: "bg-amber-500" },
          ].map((m) => {
            const pct = m.goal ? Math.min(100, Math.round((m.val / m.goal) * 100)) : 0;
            return (
              <div key={m.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[var(--fg-muted)]">{m.label}</span>
                  <span className="text-[var(--fg)] font-bold tabular-nums">
                    {m.val}g{m.goal ? ` / ${m.goal}g` : ""}
                  </span>
                </div>
                <div className="h-1.5 bg-[var(--surface)] rounded-full overflow-hidden border border-[var(--line)]">
                  <div
                    className={`h-full ${m.color} rounded-full transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Hydration Tracker */}
        <div className="bg-sky-500/8 border border-sky-500/25 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Droplets className="w-4 h-4 text-sky-500" />
              <h4 className="text-xs font-black text-[var(--fg)]">Hydration</h4>
            </div>
            <span className="text-xs font-black text-sky-600 dark:text-sky-400 tabular-nums">
              {(snapWaterMl / 1000).toFixed(2)} / {(snapWaterGoalMl / 1000).toFixed(1)}L
            </span>
          </div>
          <div className="h-2 bg-sky-500/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-500 rounded-full transition-all duration-500"
              style={{ width: `${snapWaterPct}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => void handleQuickAddWater()}
            disabled={loggingWater}
            className="w-full py-1.5 px-3 bg-[var(--surface)] hover:bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300 text-xs font-black rounded-lg transition cursor-pointer disabled:opacity-50"
          >
            {loggingWater ? "Saving..." : "+ 250ml Water"}
          </button>
        </div>

        {/* Active Program Card */}
        <div className="bg-gradient-to-br from-slate-900 to-red-950 text-white rounded-2xl p-3.5 space-y-2.5 border border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
              Active Training
            </span>
            <span className="text-[11px] font-black tabular-nums text-red-300">
              {resolvedContext.activeProgram ? `Day ${resolvedContext.activeProgram.currentDay}` : "Not Set"}
            </span>
          </div>
          {resolvedContext.activeProgram ? (
            <>
              <div>
                <h4 className="text-sm font-black uppercase tracking-tight leading-snug">
                  {resolvedContext.activeProgram.programTitle}
                </h4>
                {resolvedContext.activeProgram.lastStoppedWorkoutName && (
                  <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                    Next: {resolvedContext.activeProgram.lastStoppedWorkoutName}
                  </p>
                )}
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-300">Completion</span>
                  <span className="font-black tabular-nums">
                    {resolvedContext.activeProgram.progressPercent}%
                  </span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#E10600] rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(4, resolvedContext.activeProgram.progressPercent)}%`,
                    }}
                  />
                </div>
              </div>
              {onOpenWorkout && (
                <button
                  type="button"
                  onClick={() => onOpenWorkout(resolvedContext.activeProgram!.nextViewName)}
                  className="w-full py-2 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Continue Training</span>
                </button>
              )}
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-300">
                No primary program selected yet. Pick a workout in Training Hub to sync daily coaching.
              </p>
              {onOpenWorkout && (
                <button
                  type="button"
                  onClick={() => onOpenWorkout("training-hub")}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  Open Training Hub
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
      <div
        data-testid="integrated-ai-coach"
        className={
          fullScreen
            ? "bg-[var(--surface)] flex w-full h-[100dvh] text-left relative overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
            : "bg-[var(--surface)] border border-[var(--line)] rounded-3xl flex h-[74dvh] sm:h-[76vh] min-h-[460px] sm:min-h-[560px] max-h-[820px] text-left relative overflow-hidden shadow-sm"
        }
      >
      {/* Hidden photo picker for Meal Scan */}
      <input
        ref={mealPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleMealPhotoPicked(e)}
      />

      {/* Mobile Drawer Backdrop */}
      {(mobileLeftOpen || mobileRightOpen) && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 xl:hidden"
          onClick={() => {
            setMobileLeftOpen(false);
            setMobileRightOpen(false);
          }}
        />
      )}

      {/* 1. LEFT SIDEBAR (Docked on lg+, slide-over on <lg) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-68 lg:w-64 border-r border-[var(--line)] bg-[var(--surface)] shrink-0 transform transition-transform duration-200 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] lg:pt-0 lg:pb-0 ${
          mobileLeftOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {renderLeftSidebarContent()}
      </aside>

      {/* 2. CENTER WORKSPACE */}
      <main className="flex-1 flex flex-col min-w-0 bg-[var(--bg)] relative">
        {/* Top Bar */}
        <header className="h-14 sm:h-15 bg-[var(--surface)] border-b border-[var(--line)] px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="p-2 -ml-1 rounded-lg text-[var(--fg)] hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileLeftOpen(true)}
              aria-label="Open coach threads sidebar"
              className="lg:hidden p-2 rounded-lg text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="w-8 h-8 rounded-full bg-[#E10600]/12 border border-[#E10600]/35 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-[var(--primary)]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-[var(--fg)] truncate">
                  {sidebarMode === "meals"
                    ? "Today's Meal Log"
                    : sidebarMode === "workouts"
                      ? "Training Context"
                      : "Coach Aura"}
                </h2>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Profile Synced
                </span>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] truncate">
                {sending ? "Coach is typing..." : `${remaining} / 40 messages left today`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowStarredOnly((v) => !v)}
              className={`min-h-[32px] px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer border ${
                showStarredOnly
                  ? "bg-[#D4AF37]/20 border-[#D4AF37] text-[#8A6508] dark:text-[#F4D06F]"
                  : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)]"
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Starred</span>
            </button>
            {threadMessages.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearThread()}
                title="Reset Thread"
                className="min-h-[32px] px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:bg-[var(--danger)] hover:text-white text-[var(--fg-muted)] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1280) {
                  setMobileRightOpen((v) => !v);
                } else {
                  setDesktopRightOpen((v) => !v);
                }
              }}
              title="Toggle Today's Snapshot"
              className="min-h-[32px] px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Snapshot</span>
            </button>
          </div>
        </header>

        {/* MODE: MEAL LOG */}
        {sidebarMode === "meals" && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
                  Today's Nutrition Intake
                </p>
                <p className="text-lg font-black text-[var(--fg)] tabular-nums mt-0.5">
                  {snapCalConsumed.toLocaleString()} kcal
                  {snapCalorieTarget ? ` / ${snapCalorieTarget.toLocaleString()} kcal` : ""}
                </p>
                <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                  P {snapProt}g · C {snapCarb}g · F {snapFat}g · Water {(snapWaterMl / 1000).toFixed(2)}L
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => mealPhotoInputRef.current?.click()}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Scan Meal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarMode("chat");
                    void sendMessageText("Plan my remaining meals today based on what I already logged.");
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer"
                >
                  Ask Coach
                </button>
              </div>
            </div>

            {todayFoods.length === 0 ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-dashed border-[var(--line)] p-6 text-center space-y-2">
                <Utensils className="w-7 h-7 text-[var(--fg-muted)] mx-auto" />
                <p className="text-sm font-bold text-[var(--fg)]">No meals logged today yet</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Tap Scan Meal above or ask Coach Aura to suggest a meal tailored to your allergies, dislikes, and calorie budget.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {todayFoods.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--fg)] truncate">
                        {entry.mealName || "Logged Meal"}
                      </p>
                      <p className="text-xs text-[var(--fg-muted)] tabular-nums">
                        {entry.mealSlot || "Meal"} · P {Math.round(entry.proteinG || 0)}g · C{" "}
                        {Math.round(entry.carbsG || 0)}g · F {Math.round(entry.fatG || 0)}g
                      </p>
                    </div>
                    <span className="text-sm font-black text-[var(--primary)] tabular-nums shrink-0">
                      {Math.round(entry.calories || 0)} kcal
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MODE: WORKOUTS */}
        {sidebarMode === "workouts" && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[var(--primary)]">
                  Active Training Context
                </span>
                <span className="text-xs font-bold text-[var(--fg-muted)]">
                  {resolvedContext.completedSessions.currentStreakDays}d streak
                </span>
              </div>
              {resolvedContext.activeProgram ? (
                <div className="space-y-2">
                  <h4 className="text-base font-black uppercase text-[var(--fg)]">
                    {resolvedContext.activeProgram.programTitle}
                  </h4>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Day {resolvedContext.activeProgram.currentDay} of{" "}
                    {resolvedContext.activeProgram.totalWorkouts} ·{" "}
                    {resolvedContext.activeProgram.progressPercent}% complete
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {onOpenWorkout && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkout(resolvedContext.activeProgram!.nextViewName)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Resume Program</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSidebarMode("chat");
                        void sendMessageText(
                          `Adapt Day ${resolvedContext.activeProgram!.currentDay} of ${resolvedContext.activeProgram!.programTitle} to my current energy and equipment.`
                        );
                      }}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold cursor-pointer"
                    >
                      Ask Coach to Adapt Today
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--fg-muted)]">
                  No active program selected. Ask Coach Aura which program fits your onboarding goals and equipment best!
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
                Recent Completed Activity
              </p>
              <p className="text-xs text-[var(--fg)]">
                Total workouts logged: <strong>{resolvedContext.workoutHistory.totalLoggedSetsOrExercises}</strong> · Cardio sessions:{" "}
                <strong>{resolvedContext.workoutHistory.cardioSessionsCount}</strong>
              </p>
              {resolvedContext.workoutHistory.recentExerciseNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {resolvedContext.workoutHistory.recentExerciseNames.map((name) => (
                    <span
                      key={name}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)]"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODE: CHAT STREAM */}
        {sidebarMode === "chat" && (
          <div
            ref={scrollBoxRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
              setShowScrollBtn(distFromBottom > 140);
            }}
            className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4 relative"
          >
            {hasOlder && (
              <div className="text-center pb-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg-muted)] cursor-pointer"
                >
                  Load older messages
                </button>
              </div>
            )}

            <div className="flex justify-center">
              <span className="px-3 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[10px] font-bold text-[var(--fg-muted)]">
                Today · {resolvedContext.activeProgram ? resolvedContext.activeProgram.programTitle : "Coach Aura"}
              </span>
            </div>

            {loadingHistory ? (
              <div className="py-12 text-center text-xs text-[var(--fg-muted)]">
                Loading conversation...
              </div>
            ) : displayedMessages.length === 0 && !sending ? (
              <div className="py-4 space-y-4 max-w-xl mx-auto">
                {/* Real Context Welcome Bubble */}
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#E10600] to-slate-900 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-white" />
                  </div>
                  <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl rounded-tl-sm p-4 space-y-2.5 shadow-xs">
                    <p className="text-sm font-black text-[var(--fg)]">
                      {showStarredOnly
                        ? "No starred messages yet"
                        : `Ready when you are, ${resolvedContext.profile.displayName}.`}
                    </p>
                    <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                      {showStarredOnly
                        ? "Tap any message in a conversation to star it for quick reference."
                        : `I'm synced with your profile (${
                            resolvedContext.fitnessGoals.primaryGoal || "Personal Fitness"
                          }${
                            resolvedContext.activeProgram
                              ? ` · ${resolvedContext.activeProgram.programTitle} Day ${resolvedContext.activeProgram.currentDay}`
                              : ""
                          }${
                            snapCalorieTarget
                              ? ` · ${snapCalorieTarget.toLocaleString()} kcal goal`
                              : ""
                          }). Ask about form tweaks, meal swaps, or recovery anytime.`}
                    </p>
                  </div>
                </div>

                {!showStarredOnly && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {COACH_SUGGESTED_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={sending || remaining <= 0}
                        onClick={() => void sendMessageText(prompt)}
                        className="p-3 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-xs font-bold text-[var(--fg)] text-left cursor-pointer transition disabled:opacity-40"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              displayedMessages.map((msg, idx) => {
                const isUser = msg.role === "user";
                const isStarred = !!starredIds[msg.id];
                const showActions = selectedMsgId === msg.id;
                const isLatestAssistant = !isUser && idx === displayedMessages.length - 1 && !sending;
                const parsed = isUser
                  ? { cleanText: msg.message, workoutTweak: null, mealCard: null, programCard: null }
                  : parseCoachStructuredWidgets(msg.message);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-1.5`}
                  >
                    <div
                      onClick={() => setSelectedMsgId(showActions ? null : msg.id)}
                      className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed shadow-xs cursor-pointer border ${
                        isUser
                          ? "bg-slate-900 dark:bg-[#E10600] text-white border-transparent rounded-tr-sm"
                          : "bg-[var(--surface)] text-[var(--fg)] border-[var(--line)] rounded-tl-sm"
                      }`}
                    >
                      {renderMarkdownText(parsed.cleanText, isUser)}

                      {/* Embedded Interactive Widget 1: Workout Adjustment Card */}
                      {parsed.workoutTweak && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 rounded-xl border border-[#E10600]/25 bg-[#E10600]/6 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-[#E10600] text-white flex items-center justify-center shrink-0">
                                <Dumbbell className="w-3.5 h-3.5" />
                              </span>
                              <span className="text-[11px] font-black uppercase tracking-wide text-[var(--fg)]">
                                {parsed.workoutTweak.title || "Workout Tweak"}
                              </span>
                            </div>
                            {parsed.workoutTweak.badge && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E10600]/15 text-[#E10600]">
                                {parsed.workoutTweak.badge}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs bg-[var(--surface)] rounded-lg p-3 border border-[var(--line)]">
                            <div className="flex-1 min-w-0">
                              <span className="text-[10px] font-bold uppercase text-[var(--fg-muted)] block">
                                Replace
                              </span>
                              <span className="line-through text-[var(--fg-muted)] font-medium">
                                {parsed.workoutTweak.replaceExercise}
                              </span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[var(--primary)] hidden sm:block shrink-0" />
                            <div className="flex-1 min-w-0">
                              <span className="text-[10px] font-bold uppercase text-[var(--primary)] block">
                                With
                              </span>
                              <span className="font-black text-[var(--fg)] block">
                                {parsed.workoutTweak.withExercise}
                              </span>
                              <span className="text-[11px] text-[var(--fg-muted)] block mt-0.5">
                                {parsed.workoutTweak.prescription}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] text-[var(--fg-muted)] flex-1 min-w-0">
                              {parsed.workoutTweak.cue || "Keep movement controlled with clean form."}
                            </p>
                            <button
                              type="button"
                              disabled={Boolean(appliedTweaks[msg.id])}
                              onClick={() =>
                                handleApplyWorkoutTweak(
                                  msg.id,
                                  parsed.workoutTweak!.withExercise,
                                  parsed.workoutTweak!.replaceExercise,
                                  parsed.workoutTweak!.cue
                                )
                              }
                              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                                appliedTweaks[msg.id]
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 cursor-default"
                                  : "bg-[var(--primary)] text-white hover:opacity-90"
                              }`}
                            >
                              {appliedTweaks[msg.id] ? (
                                <>
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  <span>Applied</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Mark Applied</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Embedded Interactive Widget 2: Inline Meal Macro Card */}
                      {parsed.mealCard && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/6 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                <Utensils className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0">
                                <h4 className="text-xs sm:text-sm font-black text-[var(--fg)] truncate">
                                  {parsed.mealCard.dishName}
                                </h4>
                                <p className="text-[11px] text-[var(--fg-muted)] truncate">
                                  {parsed.mealCard.subtitle || "Balanced Coach Meal"}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs sm:text-sm font-black text-[var(--fg)] tabular-nums shrink-0">
                              {parsed.mealCard.calories}{" "}
                              <span className="text-[10px] font-semibold text-[var(--fg-muted)]">
                                kcal
                              </span>
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 bg-[var(--surface)] rounded-lg p-2.5 border border-[var(--line)]">
                            <div>
                              <div className="flex justify-between text-[10px] mb-1">
                                <span className="text-[var(--fg-muted)] font-semibold">Protein</span>
                                <span className="font-black text-[var(--fg)]">{parsed.mealCard.proteinG}g</span>
                              </div>
                              <div className="h-1 bg-[var(--surface-2)] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.round((parsed.mealCard.proteinG / Math.max(1, snapProtGoal || 150)) * 100)
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] mb-1">
                                <span className="text-[var(--fg-muted)] font-semibold">Carbs</span>
                                <span className="font-black text-[var(--fg)]">{parsed.mealCard.carbsG}g</span>
                              </div>
                              <div className="h-1 bg-[var(--surface-2)] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#E10600] rounded-full"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.round((parsed.mealCard.carbsG / Math.max(1, snapCarbGoal || 220)) * 100)
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] mb-1">
                                <span className="text-[var(--fg-muted)] font-semibold">Fats</span>
                                <span className="font-black text-[var(--fg)]">{parsed.mealCard.fatG}g</span>
                              </div>
                              <div className="h-1 bg-[var(--surface-2)] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-amber-500 rounded-full"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.round((parsed.mealCard.fatG / Math.max(1, snapFatGoal || 70)) * 100)
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={Boolean(loggedMealCards[msg.id])}
                              onClick={() => void handleLogMealFromWidget(msg.id, parsed.mealCard!)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                                loggedMealCards[msg.id]
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 cursor-default"
                                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
                              }`}
                            >
                              {loggedMealCards[msg.id] ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Logged</span>
                                </>
                              ) : (
                                <>
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>+ Log Meal</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Embedded Interactive Widget 3: AI-Built Workout Program Card */}
                      {parsed.programCard && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          data-testid="coach-program-card"
                          className="mt-3 rounded-xl border border-[#E10600]/30 bg-[#E10600]/6 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#E10600] block">
                                AI-Built Program · {parsed.programCard.daysPerWeek} days/wk · {parsed.programCard.durationWeeks} wks
                              </span>
                              <h4 className="font-heading text-sm font-bold text-[var(--fg)] leading-snug">
                                {parsed.programCard.title}
                              </h4>
                              <p className="text-[11px] text-[var(--fg-muted)]">
                                {parsed.programCard.goal} · {parsed.programCard.level}
                              </p>
                            </div>
                          </div>

                          {parsed.programCard.why && (
                            <p className="text-[11px] text-[var(--fg-muted)] bg-[var(--surface)] border border-[var(--line)] rounded-lg px-2.5 py-1.5">
                              <strong className="text-[var(--fg)]">Why this plan: </strong>
                              {parsed.programCard.why}
                            </p>
                          )}

                          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                            {parsed.programCard.days.map((day, dIdx) => (
                              <div
                                key={`${day.day}_${dIdx}`}
                                className="rounded-lg bg-[var(--surface)] border border-[var(--line)] px-2.5 py-2"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--fg)]">
                                  <span>{day.day}</span>
                                  <span className="text-[var(--fg-muted)] font-semibold truncate">{day.focus}</span>
                                </div>
                                <div className="mt-1 space-y-0.5">
                                  {day.exercises.map((ex, eIdx) => (
                                    <div key={eIdx} className="flex items-center justify-between gap-2 text-[11px] text-[var(--fg-muted)]">
                                      <span className="truncate text-[var(--fg)]">{ex.name}</span>
                                      <span className="tabular-nums shrink-0 font-semibold">{ex.sets} × {ex.reps}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={Boolean(savedPrograms[msg.id])}
                              onClick={() => void handleSaveProgramFromWidget(msg.id, parsed.programCard!)}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                                savedPrograms[msg.id]
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 cursor-default"
                                  : "bg-[#E10600] hover:bg-[#B80500] text-white"
                              }`}
                            >
                              {savedPrograms[msg.id] ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Saved to My Programs</span>
                                </>
                              ) : (
                                <>
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>Save to My Programs</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <div
                        className={`text-[10px] mt-1.5 flex items-center justify-end gap-1 ${
                          isUser ? "text-white/75" : "text-[var(--fg-muted)]"
                        }`}
                      >
                        {isStarred && <Star className="w-2.5 h-2.5 fill-current text-[#D4AF37]" />}
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {isUser && <CheckCheck className="w-3 h-3" />}
                      </div>
                    </div>

                    {showActions && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--surface)] border border-[var(--line)] shadow-md text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.message)}
                          className="inline-flex items-center gap-1 text-[var(--fg)] font-semibold px-1.5 py-0.5 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStar(msg.id)}
                          className="inline-flex items-center gap-1 text-[#8A6508] dark:text-[#F4D06F] font-semibold px-1.5 py-0.5 cursor-pointer"
                        >
                          <Star className="w-3 h-3" /> {isStarred ? "Unstar" : "Star"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLocal(msg.id)}
                          className="inline-flex items-center gap-1 text-[var(--danger)] font-semibold px-1.5 py-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    )}

                    {!isUser &&
                      !parsed.workoutTweak &&
                      !parsed.mealCard &&
                      /(suggest|recommend|swap|adjust|replace|try\s+|consider|reduce|increase|^- )/im.test(
                        parsed.cleanText
                      ) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {decisions[msg.id] === "accepted" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Check className="w-3 h-3" /> Accepted
                            </span>
                          ) : decisions[msg.id] === "rejected" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[10px] font-bold text-[var(--fg-muted)]">
                              <X className="w-3 h-3" /> Rejected
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setSuggestionDecision(msg.id, "accepted")}
                                className="min-h-[28px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" /> Accept Suggestion
                              </button>
                              <button
                                type="button"
                                onClick={() => setSuggestionDecision(msg.id, "rejected")}
                                className="min-h-[28px] px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <X className="w-3 h-3" /> Reject
                              </button>
                            </>
                          )}
                        </div>
                      )}

                    {isLatestAssistant && remaining > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void sendMessageText("Tell me more detail about your last answer.")}
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-[11px] font-bold text-[var(--primary)] cursor-pointer"
                        >
                          Tell me more
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void sendMessageText(
                              snapCalRemaining !== null
                                ? `Suggest 2 local meal swaps that fit my remaining ${snapCalRemaining} kcal and ${Math.max(0, (snapProtGoal || 0) - snapProt)}g protein today.`
                                : "How is my protein and calorie balance today?"
                            )
                          }
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--fg)] cursor-pointer"
                        >
                          Swap for remaining macros
                        </button>
                        <button
                          type="button"
                          onClick={() => void sendMessageText("Adapt today's workout intensity and recovery plan based on my recent logs.")}
                          className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-[11px] font-semibold text-[var(--fg)] cursor-pointer"
                        >
                          Adapt today&apos;s workout
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-start gap-2">
                <div className="max-w-[85%] px-4 py-3 rounded-2xl rounded-tl-sm bg-[var(--surface)] border border-[var(--line)] text-xs sm:text-[13px] text-[var(--fg)] space-y-2 shadow-xs">
                  {streamingText ? (
                    <div className="leading-relaxed">
                      {renderMarkdownText(parseCoachStructuredWidgets(streamingText).cleanText, false)}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-[var(--fg-muted)]">
                      <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)] animate-spin" />
                      <span>{takingLong ? "Taking longer than usual..." : "Coach Aura is thinking..."}</span>
                    </div>
                  )}
                  {takingLong && !streamingText && (
                    <button
                      type="button"
                      onClick={() => {
                        stopGeneration();
                        if (lastPromptRef.current) void sendMessageText(lastPromptRef.current, true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-white text-[11px] font-bold cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            )}
            <div ref={bottomRef} />

            {showScrollBtn && (
              <button
                type="button"
                onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth" })}
                aria-label="Scroll to latest message"
                className="sticky bottom-3 left-full ml-auto w-9 h-9 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] shadow-lg flex items-center justify-center cursor-pointer"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {errorState && (
          <div className="mx-4 mb-2 p-3 rounded-2xl bg-[var(--danger)]/12 border border-[var(--danger)]/35 text-xs text-[var(--danger)] flex items-center justify-between gap-2">
            <span>{errorState.message}</span>
            {errorState.retryText && (
              <button
                type="button"
                onClick={() => void sendMessageText(errorState.retryText!, true)}
                className="px-3 py-1 rounded-xl bg-[var(--primary)] text-white font-bold text-[11px] cursor-pointer shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Bottom Composer */}
        <form
          onSubmit={handleSubmit}
          className="bg-[var(--surface)] border-t border-[var(--line)] px-3 sm:px-4 py-2.5 shrink-0"
        >
          <div className="flex items-end gap-1.5 bg-[var(--surface-2)] border border-[var(--line)] focus-within:border-[var(--primary)] rounded-2xl p-1.5">
            <button
              type="button"
              onClick={() => mealPhotoInputRef.current?.click()}
              disabled={scanningMeal || remaining <= 0}
              title="Scan Meal Photo"
              aria-label="Scan meal photo"
              className="p-2 text-[var(--fg-muted)] hover:text-emerald-600 rounded-xl transition cursor-pointer shrink-0 disabled:opacity-40"
            >
              {scanningMeal ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={insertAdaptiveTemplate}
              title="Insert Workout Adaptation Template"
              aria-label="Insert workout adaptation template"
              className="hidden sm:block p-2 text-[var(--fg-muted)] hover:text-[var(--primary)] rounded-xl transition cursor-pointer shrink-0"
            >
              <LayoutTemplate className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleMic}
              aria-label={listening ? "Stop voice input" : "Voice input"}
              className={`p-2 rounded-xl transition cursor-pointer shrink-0 ${
                listening
                  ? "bg-[var(--danger)] text-white animate-pulse"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 112)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              disabled={remaining <= 0}
              placeholder={
                remaining <= 0
                  ? "Daily 40-message limit reached"
                  : "Ask Coach Aura about meals, macros, form tweaks, or recovery..."
              }
              className="flex-1 bg-transparent text-xs sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] resize-none outline-none py-2 px-1 max-h-28 leading-relaxed disabled:opacity-50"
            />

            {sending ? (
              <button
                type="button"
                onClick={stopGeneration}
                aria-label="Stop coach reply"
                className="p-2.5 bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] rounded-xl cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!inputText.trim() || remaining <= 0}
                aria-label="Send coach message"
                className="p-2.5 bg-[var(--primary)] hover:opacity-90 disabled:opacity-40 text-white rounded-xl cursor-pointer shrink-0 transition"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-[10px] text-[var(--fg-muted)] text-center mt-1">
            Educational coaching guidance grounded in your synced profile &amp; logs.
          </p>
        </form>
      </main>

      {/* 3. RIGHT SNAPSHOT PANEL (Docked xl+ or slide-over drawer <xl) */}
      {(desktopRightOpen || mobileRightOpen) && (
        <aside
          className={`fixed xl:static inset-y-0 right-0 z-50 w-76 xl:w-72 border-l border-[var(--line)] bg-[var(--surface)] shrink-0 transform transition-transform duration-200 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] xl:pt-0 xl:pb-0 ${
            mobileRightOpen
              ? "translate-x-0"
              : desktopRightOpen
                ? "translate-x-full xl:translate-x-0"
                : "translate-x-full xl:hidden"
          }`}
        >
          {renderRightSnapshotContent()}
        </aside>
      )}

      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

type PropsWithDefaults = AiCoachChatPanelProps;
