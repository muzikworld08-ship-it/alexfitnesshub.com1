import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  CheckCheck,
  Copy,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Star,
  Trash2,
} from "lucide-react";
import type { UserProfile } from "../../types";
import {
  clearCoachMessagesRemote,
  getLocalCoachQuota,
  getLocalDateKey,
  loadCoachMessages,
  saveCoachMessageRecord,
  sendCoachChatMessage,
  type CoachChatMessageRecord,
} from "../../services/nutritionService";
import { InlineToast, triggerRecordHaptic } from "../ui/InteractivePrimitives";

export const COACH_SUGGESTED_PROMPTS = [
  "Plan my meals today",
  "Swap a food I dislike",
  "Fix my sugar cravings",
  "Adjust my workout",
];

const PAGE_SIZE = 30;

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface Props {
  uid: string;
  user: UserProfile | null;
  bodyNeedsContext?: string;
  pendingPrompt?: string | null;
  onPendingPromptConsumed?: () => void;
  onRequireUpgrade?: () => void;
}

export default function AiCoachChatPanel({
  uid,
  user,
  bodyNeedsContext,
  pendingPrompt,
  onPendingPromptConsumed,
  onRequireUpgrade,
}: Props) {
  const todayKey = getLocalDateKey();
  const [messages, setMessages] = useState<CoachChatMessageRecord[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [takingLong, setTakingLong] = useState(false);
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

  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPromptRef = useRef<string>("");
  const recRef = useRef<SpeechRecLike | null>(null);

  const starredKey = `afh_coach_starred_${uid || "guest"}`;

  useEffect(() => {
    void fetch("/api/health", { method: "GET", cache: "no-store" }).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(starredKey);
      if (raw) setStarredIds(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      // ignore
    }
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
  }, [messages, sending, streamingText, showScrollBtn]);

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
      };
      setMessages((prev) => [...prev, partialMsg]);
      void saveCoachMessageRecord(uid, partialMsg);
    }
    setStreamingText("");
    setTakingLong(false);
    setSending(false);
  };

  const sendMessageText = async (rawText: string, skipUserAppend = false) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    lastPromptRef.current = trimmed;
    setErrorState(null);
    setStreamingText("");
    setTakingLong(false);
    setSending(true);

    let baseHistory = messages;
    if (!skipUserAppend) {
      const userMsg: CoachChatMessageRecord = {
        id: `coach_u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        message: trimmed,
        createdAt: new Date().toISOString(),
      };
      baseHistory = [...messages, userMsg];
      setMessages(baseHistory);
      void saveCoachMessageRecord(uid, userMsg);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    if (slowTimerRef.current) clearTimeout(slowTimerRef.current);
    slowTimerRef.current = setTimeout(() => {
      setTakingLong(true);
    }, 8000);

    const enrichedMessage =
      bodyNeedsContext && baseHistory.length <= 2
        ? `${trimmed}\n\n[Context from my recent logs]\n${bodyNeedsContext}`
        : trimmed;

    let gotFirstToken = false;
    const res = await sendCoachChatMessage({
      uid,
      message: enrichedMessage,
      history: baseHistory.slice(-6),
      userProfile: user ? { ...user } : null,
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

  const toggleStar = (id: string) => {
    setStarredIds((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next[id]) delete next[id];
      try {
        localStorage.setItem(starredKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    triggerRecordHaptic(12);
    setSelectedMsgId(null);
  };

  const handleCopy = (msg: string) => {
    navigator.clipboard?.writeText(msg).catch(() => {});
    setToast("Copied message");
    setSelectedMsgId(null);
  };

  const handleDeleteLocal = (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    setSelectedMsgId(null);
    setToast("Message removed from view");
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
      setToast("Voice input isn't supported in this browser");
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
      setToast("Microphone unavailable");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    const text = inputText;
    setInputText("");
    void sendMessageText(text);
  };

  const handleClearChat = async () => {
    stopGeneration();
    setMessages([]);
    setErrorState(null);
    await clearCoachMessagesRemote(uid);
  };

  const remaining = Math.max(0, 40 - usedCount);

  const displayedMessages = useMemo(() => {
    const base = showStarredOnly ? messages.filter((m) => starredIds[m.id]) : messages;
    return base.slice(-visibleCount);
  }, [messages, showStarredOnly, starredIds, visibleCount]);

  const hasOlder = !showStarredOnly && messages.length > visibleCount;

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-3 sm:p-4 flex flex-col min-h-[540px] space-y-3 text-left relative overflow-hidden">
      {/* Header & Daily Quota */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[var(--primary)] text-white flex items-center justify-center font-black text-sm shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-black tracking-tight text-[var(--fg)] leading-tight">
              24/7 AI Coach
            </h2>
            <p className="text-[11px] text-[var(--fg-muted)] leading-tight">
              {sending ? "typing..." : `${remaining} / 40 messages left today`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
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
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearChat()}
              className="min-h-[32px] px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:bg-[var(--danger)] hover:text-white text-[var(--fg-muted)] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Log with subtle WhatsApp-style dot wallpaper */}
      <div
        ref={scrollBoxRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowScrollBtn(distFromBottom > 140);
        }}
        className="flex-1 overflow-y-auto space-y-2.5 py-2 px-2 max-h-[54vh] rounded-2xl border border-[var(--line)] relative"
        style={{
          backgroundColor: "var(--bg-2)",
          backgroundImage:
            "radial-gradient(rgba(128,128,128,0.12) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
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

        <div className="text-center sticky top-0 z-10 pointer-events-none">
          <span className="inline-block px-3 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[10px] font-bold text-[var(--fg-muted)] shadow-xs">
            Today
          </span>
        </div>

        {loadingHistory ? (
          <div className="py-12 text-center text-xs text-[var(--fg-muted)]">Loading conversation...</div>
        ) : displayedMessages.length === 0 && !sending ? (
          <div className="py-6 space-y-4 text-center max-w-md mx-auto">
            <div className="space-y-1">
              <p className="text-xs font-bold text-[var(--fg)]">
                {showStarredOnly ? "No starred messages yet" : "Ask anything about meals, swaps, cravings, or workouts"}
              </p>
              <p className="text-[11px] text-[var(--fg-muted)]">
                {showStarredOnly ? "Tap any message to star it for quick reference." : "Tap a quick prompt below or type your own question."}
              </p>
            </div>
            {!showStarredOnly && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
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
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-1`}
              >
                <div
                  onClick={() => setSelectedMsgId(showActions ? null : msg.id)}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap shadow-xs cursor-pointer border ${
                    isUser
                      ? "bg-[var(--primary)] text-white border-transparent rounded-tr-sm"
                      : "bg-[var(--surface)] text-[var(--fg)] border-[var(--line)] rounded-tl-sm"
                  }`}
                >
                  {msg.message.split("\n").map((line, i) => {
                    if (line.startsWith("### ")) {
                      return (
                        <div key={i} className={`font-black uppercase text-[11px] mt-2 mb-0.5 ${isUser ? "text-white" : "text-[var(--primary)]"}`}>
                          {line.replace("### ", "")}
                        </div>
                      );
                    }
                    if (line.startsWith("- ") || line.startsWith("* ")) {
                      return (
                        <div key={i} className="pl-2 mt-0.5">
                          • {line.slice(2)}
                        </div>
                      );
                    }
                    return (
                      <p key={i} className={i > 0 ? "mt-1" : ""}>
                        {line}
                      </p>
                    );
                  })}
                  <div
                    className={`text-[9px] mt-1.5 flex items-center justify-end gap-1 ${
                      isUser ? "text-white/80" : "text-[var(--fg-subtle)]"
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
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-[var(--surface)] border border-[var(--line)] shadow-md text-[11px]">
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

                {isLatestAssistant && remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => void sendMessageText("Tell me more detail about your last answer.")}
                    className="px-2.5 py-1 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[10px] font-bold text-[var(--primary)] cursor-pointer"
                  >
                    Tell me more
                  </button>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start gap-2">
            <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-[var(--surface)] border border-[var(--line)] text-xs text-[var(--fg)] space-y-2 shadow-xs">
              {streamingText ? (
                <div className="leading-relaxed whitespace-pre-wrap">{streamingText}</div>
              ) : (
                <div className="flex items-center gap-2 text-[var(--fg-muted)]">
                  <RefreshCw className="w-3.5 h-3.5 text-[var(--primary)] animate-spin" />
                  <span>{takingLong ? "Taking longer than usual..." : "Coach is typing..."}</span>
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
      </div>

      {showScrollBtn && (
        <button
          type="button"
          onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth" })}
          aria-label="Scroll to latest message"
          className="absolute right-6 bottom-28 z-20 w-9 h-9 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] shadow-lg flex items-center justify-center cursor-pointer"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {errorState && (
        <div className="p-3 rounded-2xl bg-[var(--danger)]/12 border border-[var(--danger)]/35 text-xs text-[var(--danger)] flex items-center justify-between gap-2">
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

      {/* Composer */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={listening ? "Stop voice input" : "Voice input"}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer border ${
            listening
              ? "bg-[var(--danger)] text-white border-[var(--danger)] animate-pulse"
              : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={remaining <= 0}
          placeholder={
            remaining <= 0
              ? "Daily 40-message limit reached"
              : "Message your AI Coach..."
          }
          className="flex-1 min-h-[44px] px-4 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-50"
        />
        {sending ? (
          <button
            type="button"
            onClick={stopGeneration}
            aria-label="Stop coach reply"
            className="w-11 h-11 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <Square className="w-4 h-4 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!inputText.trim() || remaining <= 0}
            aria-label="Send coach message"
            className="w-11 h-11 rounded-full bg-[var(--primary)] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </form>

      <p className="text-[10px] text-[var(--fg-subtle)] text-center">
        Educational guidance, not medical advice.
      </p>

      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
