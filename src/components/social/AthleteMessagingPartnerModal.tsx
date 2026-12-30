import React, { useState } from "react";
import { X, Send, MessageSquare, UserPlus, Users, Sparkles, Check } from "lucide-react";
import { triggerHapticImpact, triggerHapticNotification } from "../../utils/haptics";

interface Partner {
  id: string;
  name: string;
  goal: string;
  level: string;
  online: boolean;
  avatar: string;
}

const SAMPLE_PARTNERS: Partner[] = [
  { id: "p1", name: "Marcus Vance", goal: "Hypertrophy & Strength 90", level: "Advanced", online: true, avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150" },
  { id: "p2", name: "Elena Rostova", goal: "Hybrid Warrior 180", level: "Intermediate", online: true, avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150" },
  { id: "p3", name: "David Kim", goal: "Home Workout Shred", level: "Beginner", online: false, avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150" },
];

export default function AthleteMessagingPartnerModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(SAMPLE_PARTNERS[0]);
  const [messageText, setMessageText] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ sender: string; text: string; time: string }>>([
    { sender: "Marcus Vance", text: "Hey! Just crushed Day 12 of Immortal 90. Ready for tomorrow's leg session?", time: "10:14 AM" },
  ]);
  const [sentConnected, setSentConnected] = useState(false);

  if (!isOpen) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) return;
    await triggerHapticImpact();
    const text = messageText.trim();
    setMessageText("");
    setChatLog((prev) => [...prev, { sender: "You", text, time: "Just now" }]);
    void triggerHapticNotification();
  };

  const handleConnect = async (partnerName: string) => {
    await triggerHapticImpact();
    setSentConnected(true);
    setTimeout(() => setSentConnected(false), 2500);
    void triggerHapticNotification();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl text-white overflow-hidden">
        <div className="p-5 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-500">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-base uppercase tracking-wider">Athlete Messaging & Partner Matching</h3>
              <p className="text-xs text-neutral-400">Connect directly with verified training partners</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 flex-1 overflow-hidden">
          <div className="border-r border-neutral-800 p-4 space-y-3 overflow-y-auto bg-neutral-950/50">
            <h4 className="text-xs font-black uppercase tracking-wider text-neutral-400 px-1">Recommended Partners</h4>
            {SAMPLE_PARTNERS.map((p) => (
              <div
                key={p.id}
                onClick={() => {
                  setSelectedPartner(p);
                  void triggerHapticImpact();
                }}
                className={`p-3 rounded-2xl border cursor-pointer transition-all flex items-center gap-3 ${
                  selectedPartner?.id === p.id
                    ? "bg-red-600/10 border-red-500/40 text-white"
                    : "bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700"
                }`}
              >
                <div className="relative">
                  <img src={p.avatar} alt={p.name} className="w-11 h-11 rounded-full object-cover border border-neutral-700" />
                  {p.online && <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-neutral-900" />}
                </div>
                <div className="min-w-0 flex-1">
                  <h5 className="font-bold text-sm truncate">{p.name}</h5>
                  <p className="text-[11px] text-neutral-400 truncate">{p.goal}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="md:col-span-2 flex flex-col bg-neutral-900">
            {selectedPartner ? (
              <>
                <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/40">
                  <div className="flex items-center gap-3">
                    <img src={selectedPartner.avatar} alt={selectedPartner.name} className="w-9 h-9 rounded-full object-cover border" />
                    <div>
                      <h4 className="font-bold text-sm">{selectedPartner.name}</h4>
                      <span className="text-[11px] text-emerald-400 font-medium">Active Training Goal: {selectedPartner.goal}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleConnect(selectedPartner.name)}
                    className="min-h-[34px] px-3 rounded-xl bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-600/30 flex items-center gap-1.5 cursor-pointer"
                  >
                    {sentConnected ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                    <span>{sentConnected ? "Connected!" : "Add Partner"}</span>
                  </button>
                </div>

                <div className="flex-1 p-4 overflow-y-auto space-y-3">
                  {chatLog.map((c, idx) => (
                    <div key={idx} className={`flex flex-col ${c.sender === "You" ? "items-end" : "items-start"}`}>
                      <div className="text-[10px] text-neutral-500 mb-1 px-1">{c.sender} • {c.time}</div>
                      <div
                        className={`max-w-[80%] p-3 rounded-2xl text-xs leading-relaxed ${
                          c.sender === "You" ? "bg-red-600 text-white rounded-br-none" : "bg-neutral-800 text-neutral-200 rounded-bl-none"
                        }`}
                      >
                        {c.text}
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSend} className="p-3 border-t border-neutral-800 flex items-center gap-2 bg-neutral-950/40">
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder={`Message ${selectedPartner.name}...`}
                    className="flex-1 min-h-[42px] px-4 rounded-xl bg-neutral-900 border border-neutral-800 text-sm text-white focus:outline-none focus:border-red-500"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Send</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-neutral-500 text-sm">Select a partner to start messaging</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
