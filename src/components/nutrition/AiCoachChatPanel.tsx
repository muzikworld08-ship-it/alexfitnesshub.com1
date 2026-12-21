import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, Send, Sparkles, Square, Trash2 } from "lucide-react";
import type { UserProfile } from "../../types";
import {
  clearCoachMessagesRemote,
  getLocalCoachQuota,
  getLocalDateKey,
  loadCoachMessages,
  saveCoachMessageRecord,
  sendCoachChatMessage,
  type CoachChatMessageRecord
} from "../../services/nutritionService";

export const COACH_SUGGESTED_PROMPTS = [
  "Plan my meals today",
  "Swap a food I dislike",
  "Fix my sugar cravings",
  "Adjust my workout"
];

interface Props {
  uid: string;
  user: UserProfile | null;
  onRequireUpgrade?: () => void;
}

export default function AiCoachChatPanel({ uid, user, onRequireUpgrade }: Props) {
  const todayKey = getLocalDateKey();
  const [messages, setMessages] = useState<CoachChatMessageRecord[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [takingLong, setTakingLong] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; retryText?: string } | null>(null);
  const [usedCount, setUsedCount] = useState<number>(() => getLocalCoachQuota(uid, todayKey));
  const [loadingHistory, setLoadingHistory] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPromptRef = useRef<string>("");

  // Silent server warm-up when Coach opens
  useEffect(() => {
    void fetch("/api/health", { method: "GET", cache: "no-store" }).catch(() => {});
  }, []);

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
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, streamingText]);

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
        createdAt: new Date().toISOString()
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
        createdAt: new Date().toISOString()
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

    let gotFirstToken = false;
    const res = await sendCoachChatMessage({
      uid,
      message: trimmed,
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
      }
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
        retryText: res.limitReached ? undefined : trimmed
      });
      return;
    }

    const aiMsg: CoachChatMessageRecord = {
      id: `coach_a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: "assistant",
      message: res.reply,
      createdAt: new Date().toISOString()
    };
    setStreamingText("");
    setTakingLong(false);
    setMessages((prev) => [...prev, aiMsg]);
    void saveCoachMessageRecord(uid, aiMsg);
    setSending(false);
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

  return (
    <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 flex flex-col min-h-[520px] space-y-3 text-left">
      {/* Header & Daily Quota */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)] dark:border-white/10">
        <div className="space-y-0.5">
          <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E53935]" />
            24/7 AI Coach
          </h2>
          <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
            Tailored to your body metrics, country, budget &amp; training split.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 text-[10px] font-mono text-neutral-200">
            {remaining} / 40 left
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearChat()}
              className="min-h-[32px] px-2.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-[#E53935] text-neutral-200 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Chat Log */}
      <div className="flex-1 overflow-y-auto space-y-3 py-1 max-h-[52vh] pr-1">
        {loadingHistory ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)] dark:text-neutral-400">Loading conversation...</div>
        ) : messages.length === 0 && !sending ? (
          <div className="py-6 space-y-4 text-center max-w-md mx-auto">
            <div className="w-11 h-11 rounded-2xl bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold text-[var(--text)] dark:text-white">Ask anything about meals, swaps, cravings, or workouts</p>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
                Tap a quick prompt below or type your own question.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              {COACH_SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending || remaining <= 0}
                  onClick={() => void sendMessageText(prompt)}
                  className="p-3 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-xs font-bold text-[var(--text)] dark:text-white text-left cursor-pointer transition disabled:opacity-40"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              const isLatestAssistant = !isUser && idx === messages.length - 1 && !sending;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"} gap-1`}
                >
                  <div className={`flex items-start gap-2.5 ${isUser ? "justify-end" : "justify-start"} w-full`}>
                    {!isUser && (
                      <div className="w-7 h-7 rounded-full bg-[#E53935] text-white text-xs font-black flex items-center justify-center shrink-0">
                        A
                      </div>
                    )}
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? "bg-[#E53935] text-white rounded-tr-none"
                          : "bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/10 text-neutral-100 rounded-tl-none"
                      }`}
                    >
                      {msg.message.split("\n").map((line, i) => {
                        if (line.startsWith("### ")) {
                          return (
                            <div key={i} className="font-black text-[#8A6508] dark:text-[#F4D06F] uppercase text-[11px] mt-2 mb-0.5">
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
                        className={`text-[9px] font-mono mt-1.5 text-right ${
                          isUser ? "text-red-100" : "text-neutral-500"
                        }`}
                      >
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                  {isLatestAssistant && remaining > 0 && (
                    <button
                      type="button"
                      onClick={() => void sendMessageText("Tell me more detail about your last answer.")}
                      className="ml-9 px-2.5 py-1 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.05] hover:bg-neutral-200/70 dark:hover:bg-white/[0.1] border border-[var(--border)] dark:border-white/10 text-[10px] font-bold text-[#8A6508] dark:text-[#F4D06F] cursor-pointer"
                    >
                      Tell me more
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}

        {sending && (
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-full bg-[#E53935] text-white text-xs font-black flex items-center justify-center shrink-0 animate-pulse">
              A
            </div>
            <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-tl-none bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/10 text-xs text-neutral-100 space-y-2">
              {streamingText ? (
                <div className="leading-relaxed whitespace-pre-wrap">{streamingText}</div>
              ) : (
                <div className="flex items-center gap-2 text-[var(--text-muted)] dark:text-neutral-300">
                  <RefreshCw className="w-3.5 h-3.5 text-[#E53935] animate-spin" />
                  <span>{takingLong ? "Taking longer than usual..." : "Coach is typing..."}</span>
                </div>
              )}
              {takingLong && !streamingText && (
                <button
                  type="button"
                  onClick={() => {
                    stopGeneration();
                    if (lastPromptRef.current) {
                      void sendMessageText(lastPromptRef.current, true);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#E53935] text-white text-[11px] font-bold cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error & Retry */}
      {errorState && (
        <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorState.message}</span>
          {errorState.retryText && (
            <button
              type="button"
              onClick={() => void sendMessageText(errorState.retryText!, true)}
              className="px-3 py-1 rounded-xl bg-[#E53935] text-white font-bold text-[11px] cursor-pointer shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Quick Prompts Bar when chat is active */}
      {messages.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {COACH_SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending || remaining <= 0}
              onClick={() => void sendMessageText(prompt)}
              className="px-2.5 py-1 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.05] hover:bg-neutral-200/70 dark:hover:bg-white/[0.1] border border-[var(--border)] dark:border-white/10 text-[10px] font-bold text-neutral-200 whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input Composer (stays editable while streaming) */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={remaining <= 0}
          placeholder={
            remaining <= 0
              ? "Daily 40-message limit reached — resets tomorrow"
              : "Ask your 24/7 AI Coach..."
          }
          className="flex-1 min-h-[44px] px-3.5 rounded-2xl bg-black/50 border border-[var(--border)] dark:border-white/15 text-xs text-white placeholder:text-neutral-500 focus:border-[#E53935] focus:outline-none disabled:opacity-50"
        />
        {sending ? (
          <button
            type="button"
            onClick={stopGeneration}
            aria-label="Stop coach reply"
            className="min-h-[44px] px-4 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!inputText.trim() || remaining <= 0}
            aria-label="Send coach message"
            className="min-h-[44px] px-4 rounded-2xl bg-[#E53935] hover:bg-red-600 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        )}
      </form>

      <p className="text-[10px] text-neutral-500 text-center">
        Educational guidance, not medical advice.
      </p>
    </div>
  );
}
