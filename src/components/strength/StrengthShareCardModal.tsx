import React, { useState } from "react";
import { Download, Share2 } from "lucide-react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { DraggableBottomSheet, InlineToast, triggerRecordHaptic } from "../ui/InteractivePrimitives";

interface StrengthShareCardModalProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  username: string;
  exerciseName: string;
  displayValue: string;
  rank?: number;
  badgeTitle?: string;
}

export default function StrengthShareCardModal({
  open,
  onClose,
  userId,
  username,
  exerciseName,
  displayValue,
  rank,
  badgeTitle,
}: StrengthShareCardModalProps) {
  const [posting, setPosting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const renderCardDataUrl = (): string => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, 1080, 1080);

    // Subtle red diagonal accent
    ctx.fillStyle = "#E10600";
    ctx.fillRect(0, 0, 1080, 16);
    ctx.fillRect(0, 1064, 1080, 16);

    ctx.textAlign = "center";
    ctx.fillStyle = "#D4AF37";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("ALEXFITNESSHUB STRENGTH RANKINGS", 540, 130);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 62px sans-serif";
    ctx.fillText(exerciseName.toUpperCase(), 540, 340);

    ctx.fillStyle = "#E10600";
    ctx.font = "bold 96px sans-serif";
    ctx.fillText(displayValue, 540, 480);

    if (rank) {
      const rankColor = rank === 1 ? "#FFD700" : rank === 2 ? "#C0C0C0" : rank === 3 ? "#CD7F32" : "#FFFFFF";
      ctx.fillStyle = rankColor;
      ctx.font = "bold 54px sans-serif";
      ctx.fillText(`RANK #${rank}`, 540, 595);
    }

    if (badgeTitle) {
      ctx.fillStyle = "#D4AF37";
      ctx.font = "bold 34px sans-serif";
      ctx.fillText(`BADGE: ${badgeTitle.toUpperCase()}`, 540, 680);
    }

    ctx.fillStyle = "#CCCCCC";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText(`@${username.replace(/^@/, "")}`, 540, 840);

    ctx.fillStyle = "#888888";
    ctx.font = "26px sans-serif";
    ctx.fillText("Verified Strength Record", 540, 910);

    return canvas.toDataURL("image/png");
  };

  const handleDownload = () => {
    const url = renderCardDataUrl();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `afh-strength-${exerciseName.toLowerCase().replace(/\s+/g, "-")}.png`;
    a.click();
    triggerRecordHaptic(18);
    setToast("Share card downloaded");
  };

  const handlePostToCommunity = async () => {
    if (!userId) return;
    setPosting(true);
    try {
      await addDoc(collection(db, "community_posts"), {
        userId,
        authorId: userId,
        authorName: username,
        type: "achievement",
        content: `Verified Strength Achievement: ${exerciseName} — ${displayValue}${rank ? ` (Rank #${rank})` : ""}${badgeTitle ? ` · ${badgeTitle}` : ""}!`,
        likes: [],
        comments: [],
        createdAt: new Date().toISOString(),
        serverCreatedAt: serverTimestamp(),
      });
      triggerRecordHaptic([16, 20, 16]);
      setToast("Shared to Community feed");
    } catch {
      setToast("Could not post right now — try downloading instead");
    } finally {
      setPosting(false);
    }
  };

  return (
    <DraggableBottomSheet open={open} onClose={onClose} title="Share Strength Card">
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#111111] border border-[#2C2C2C] p-6 text-center text-white space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#D4AF37]">
            AlexFitnessHub Strength Rankings
          </p>
          <h4 className="text-xl font-black uppercase">{exerciseName}</h4>
          <p className="text-3xl font-black text-[#E10600]">{displayValue}</p>
          {rank && (
            <p className="text-sm font-black text-[#FFD700]">Rank #{rank}</p>
          )}
          {badgeTitle && (
            <p className="text-xs font-semibold text-[#D4AF37]">{badgeTitle}</p>
          )}
          <p className="text-xs text-neutral-400 pt-2">@{username.replace(/^@/, "")}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Download
          </button>
          <button
            type="button"
            disabled={posting || !userId}
            onClick={() => void handlePostToCommunity()}
            className="h-11 rounded-xl bg-[var(--primary)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" /> {posting ? "Posting..." : "Post Achievement"}
          </button>
        </div>
      </div>
      <InlineToast message={toast} onDismiss={() => setToast(null)} />
    </DraggableBottomSheet>
  );
}
