import React, { useState, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { Mail, Send, RefreshCw, Inbox, AlertCircle, ArrowLeft, CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet?: string;
  subject?: string;
  from?: string;
  date?: string;
}

export default function GmailView() {
  const { user, loginWithGoogle } = useApp();
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Compose state
  const [isComposing, setIsComposing] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState(false);

  // Confirmation modal state for destructive/mutating send operation (MANDATORY per Workspace Integration rules)
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const fetchGmailMessages = async () => {
    setLoading(true);
    setError(null);
    try {
      const accessToken = (window as any).__googleAccessToken || null;
      if (!accessToken) {
        setError("Please sign in with Google to access your Gmail inbox.");
        setLoading(false);
        return;
      }

      const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        if (res.status === 401) {
          setError("Session token expired or unauthorized. Please re-authenticate.");
        } else {
          setError(`Failed to fetch Gmail messages (status ${res.status}).`);
        }
        setLoading(false);
        return;
      }

      const data = await res.json();
      const rawList = data.messages || [];

      // Fetch summary headers for each message
      const detailedList: GmailMessageSummary[] = await Promise.all(
        rawList.map(async (msg: { id: string; threadId: string }) => {
          try {
            const detailRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, {
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!detailRes.ok) return { id: msg.id, threadId: msg.threadId, snippet: "Loading snippet..." };
            const detailData = await detailRes.json();
            const headers = detailData.payload?.headers || [];
            const subHeader = headers.find((h: any) => h.name.toLowerCase() === "subject");
            const fromHeader = headers.find((h: any) => h.name.toLowerCase() === "from");
            const dateHeader = headers.find((h: any) => h.name.toLowerCase() === "date");
            return {
              id: msg.id,
              threadId: msg.threadId,
              snippet: detailData.snippet || "",
              subject: subHeader?.value || "(No Subject)",
              from: fromHeader?.value || "Unknown Sender",
              date: dateHeader?.value ? new Date(dateHeader.value).toLocaleDateString() : "",
            };
          } catch {
            return { id: msg.id, threadId: msg.threadId };
          }
        })
      );

      setMessages(detailedList);
    } catch (err: any) {
      console.error("Error fetching Gmail messages:", err);
      setError(err?.message || "Failed to load Gmail messages.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGmailMessages();
  }, []);

  const handleFetchMessageDetail = async (id: string) => {
    setLoadingDetail(true);
    try {
      const accessToken = (window as any).__googleAccessToken || null;
      if (!accessToken) return;
      const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSelectedMessage(data);
      }
    } catch (err) {
      console.error("Failed to load message detail:", err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSendEmailPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim() || !subject.trim() || !body.trim()) {
      alert("Please fill in recipient, subject, and message body.");
      return;
    }
    // MANDATORY USER CONFIRMATION PER WORKSPACE INTEGRATION SKILL RULES BEFORE SENDING EMAIL
    setShowConfirmModal(true);
  };

  const executeSendEmail = async () => {
    setShowConfirmModal(false);
    setSending(true);
    setSendSuccess(false);
    try {
      const accessToken = (window as any).__googleAccessToken || null;
      if (!accessToken) {
        alert("Authentication required. Please sign in with Google.");
        setSending(false);
        return;
      }

      const emailLines = [
        `To: ${recipient}`,
        `Subject: ${subject}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        ``,
        body,
      ];
      const rawEmail = btoa(emailLines.join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

      const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw: rawEmail }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Failed to send email (status ${res.status})`);
      }

      setSendSuccess(true);
      setRecipient("");
      setSubject("");
      setBody("");
      setTimeout(() => {
        setIsComposing(false);
        setSendSuccess(false);
        fetchGmailMessages();
      }, 1500);
    } catch (err: any) {
      console.error("Error sending email:", err);
      alert(`Error sending email: ${err?.message || "Unknown error"}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 text-white">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <Mail className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              Gmail Hub & Mail Center
              <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 border border-red-500/30 font-medium">
                Connected
              </span>
            </h1>
            <p className="text-sm text-zinc-400">
              Read messages and send workout updates securely via your Google Workspace Gmail account.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchGmailMessages}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium transition-colors border border-zinc-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh Inbox
          </button>
          <button
            onClick={() => {
              setIsComposing(true);
              setSelectedMessage(null);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-red-600/20"
          >
            <Send className="w-4 h-4" />
            Compose Message
          </button>
        </div>
      </div>

      {/* Error / Auth Notice */}
      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/60 text-red-300 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span className="text-sm">{error}</span>
          </div>
          <button
            onClick={() => loginWithGoogle()}
            className="px-4 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Message List */}
        <div className="lg:col-span-1 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 overflow-hidden flex flex-col h-[600px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-800">
            <h2 className="text-sm font-semibold text-zinc-300 flex items-center gap-2">
              <Inbox className="w-4 h-4 text-red-400" /> Inbox Messages ({messages.length})
            </h2>
          </div>
          <div className="overflow-y-auto space-y-2 flex-1 pr-1">
            {loading && messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-zinc-500">
                <RefreshCw className="w-6 h-6 animate-spin mb-2" />
                <p className="text-sm">Loading messages...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="text-center py-20 text-zinc-500">
                <Mail className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No messages found in inbox.</p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  onClick={() => handleFetchMessageDetail(msg.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    selectedMessage?.id === msg.id
                      ? "bg-red-500/10 border-red-500/40"
                      : "bg-zinc-800/40 border-zinc-800/80 hover:bg-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-zinc-300 truncate max-w-[180px]">
                      {msg.from?.split("<")[0] || "Unknown"}
                    </span>
                    <span className="text-[10px] text-zinc-500">{msg.date}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-white truncate mb-1">{msg.subject}</h3>
                  <p className="text-xs text-zinc-400 line-clamp-2">{msg.snippet}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Detail / Compose Pane */}
        <div className="lg:col-span-2 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-6 h-[600px] flex flex-col">
          {isComposing ? (
            <div className="flex flex-col h-full">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-zinc-800">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Send className="w-5 h-5 text-red-400" /> New Gmail Message
                </h2>
                <button
                  onClick={() => setIsComposing(false)}
                  className="text-xs text-zinc-400 hover:text-white px-3 py-1.5 rounded-lg bg-zinc-800"
                >
                  Cancel
                </button>
              </div>

              {sendSuccess ? (
                <div className="flex flex-col items-center justify-center flex-1 text-center">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-3" />
                  <h3 className="text-lg font-semibold text-white">Email Sent Successfully!</h3>
                  <p className="text-sm text-zinc-400">Your message was sent securely via Gmail API.</p>
                </div>
              ) : (
                <form onSubmit={handleSendEmailPrompt} className="flex flex-col flex-1 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">Recipient Email</label>
                    <input
                      type="email"
                      required
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="athlete@example.com"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">Subject</label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="My Weekly Workout Progress Report"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div className="flex-1 flex flex-col">
                    <label className="block text-xs font-medium text-zinc-400 mb-1">Message Body</label>
                    <textarea
                      required
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Write your email body here..."
                      className="w-full flex-1 bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm text-white focus:outline-none focus:border-red-500 resize-none"
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsComposing(false)}
                      className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-medium transition-colors"
                    >
                      Discard
                    </button>
                    <button
                      type="submit"
                      disabled={sending}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-red-600/20 disabled:opacity-50"
                    >
                      {sending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      Send Email
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : selectedMessage ? (
            <div className="flex flex-col h-full">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-zinc-800">
                <button
                  onClick={() => setSelectedMessage(null)}
                  className="flex items-center gap-2 text-xs text-zinc-400 hover:text-white px-3 py-1.5 rounded-lg bg-zinc-800 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to List
                </button>
                <span className="text-xs text-zinc-500">
                  {selectedMessage.payload?.headers?.find((h: any) => h.name.toLowerCase() === "date")?.value || ""}
                </span>
              </div>
              <div className="overflow-y-auto flex-1 space-y-4 pr-1">
                <div>
                  <h2 className="text-xl font-bold text-white mb-2">
                    {selectedMessage.payload?.headers?.find((h: any) => h.name.toLowerCase() === "subject")?.value || "(No Subject)"}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    From: <span className="text-zinc-200">{selectedMessage.payload?.headers?.find((h: any) => h.name.toLowerCase() === "from")?.value || ""}</span>
                  </p>
                </div>
                <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-4 text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
                  {selectedMessage.snippet || "No preview text available."}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center flex-1 text-center text-zinc-500">
              <Mail className="w-12 h-12 mb-3 opacity-30 text-red-400" />
              <h3 className="text-base font-semibold text-zinc-300">Select a message</h3>
              <p className="text-xs text-zinc-500 max-w-sm mt-1">
                Choose a message from your inbox on the left to read its contents or click Compose Message to send a new workout email.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Confirmation Modal for Mutating Action (Workspace Integration rule) */}
      <AnimatePresence>
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl"
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">Confirm Send Email</h3>
                  <p className="text-xs text-zinc-400">You are about to send an email via your Gmail account.</p>
                </div>
              </div>
              <div className="bg-zinc-950 rounded-xl p-3 mb-6 space-y-1 text-xs text-zinc-300 border border-zinc-800">
                <p><strong className="text-zinc-400">To:</strong> {recipient}</p>
                <p><strong className="text-zinc-400">Subject:</strong> {subject}</p>
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeSendEmail}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors shadow-lg shadow-red-600/20"
                >
                  Confirm & Send
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
