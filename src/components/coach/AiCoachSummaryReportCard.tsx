import React, { useState } from "react";
import { Sparkles, Trophy, TrendingUp, ShieldCheck, Flame, RefreshCw, ChevronRight } from "lucide-react";
import { triggerHapticImpact, triggerHapticNotification } from "../../utils/haptics";

export default function AiCoachSummaryReportCard({ userDisplayName }: { userDisplayName?: string }) {
  const [generating, setGenerating] = useState(false);
  const [reportData, setReportData] = useState<{
    summary: string;
    weeklyScore: number;
    milestoneForecast: string;
    recoveryTip: string;
  } | null>({
    summary: "Solid consistency this week! Your push strength and cardiovascular endurance have increased by 4.2%.",
    weeklyScore: 92,
    milestoneForecast: "On track to hit your 90-day hypertrophy and fat loss target 8 days ahead of schedule!",
    recoveryTip: "Prioritize 8 hours of sleep and adequate electrolyte intake over the next 48 hours for optimal neuromuscular repair.",
  });

  const generateReport = async () => {
    await triggerHapticImpact();
    setGenerating(true);
    setTimeout(() => {
      setReportData({
        summary: `Amazing progress, ${userDisplayName || "Athlete"}! Your training volume and consistency are hitting peak performance zones.`,
        weeklyScore: 96,
        milestoneForecast: "Projected to break personal records on compound lifts within the next 14 days.",
        recoveryTip: "Great work on high-intensity splits. Add 15 minutes of active mobility tomorrow morning.",
      });
      setGenerating(false);
      void triggerHapticNotification();
    }, 1200);
  };

  return (
    <div className="bg-gradient-to-br from-neutral-900 via-neutral-900 to-red-950/40 border border-neutral-800 rounded-3xl p-6 text-white shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-2xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-500">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-black text-base uppercase tracking-wider">Weekly AI Coach Summary & Forecast</h3>
            <p className="text-xs text-neutral-400">Personalized weekly intelligence & milestone prediction</p>
          </div>
        </div>
        <button
          onClick={generateReport}
          disabled={generating}
          className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
        >
          {generating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>Refresh Analysis</span>
        </button>
      </div>

      {reportData && (
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-neutral-400 block font-bold">Weekly Score</span>
                <span className="text-xl font-black text-emerald-400">{reportData.weeklyScore}/100</span>
              </div>
            </div>
            <div className="bg-neutral-950/70 border border-neutral-800 rounded-2xl p-4 md:col-span-2 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-neutral-400 block font-bold">Milestone Forecast</span>
                <p className="text-xs font-semibold text-neutral-200">{reportData.milestoneForecast}</p>
              </div>
            </div>
          </div>

          <div className="bg-neutral-950/80 border border-neutral-800/80 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-red-400">
              <Flame className="w-4 h-4" />
              <span>Coach Performance Breakdown</span>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed">{reportData.summary}</p>
          </div>

          <div className="bg-neutral-950/80 border border-neutral-800/80 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Recovery & Longevity Prescription</span>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed">{reportData.recoveryTip}</p>
          </div>
        </div>
      )}
    </div>
  );
}
