import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Crown, Sparkles, X, CheckCircle2, ShieldAlert, ArrowRight, 
  Dumbbell, Activity, Video, Heart, Zap, Lock
} from "lucide-react";

interface PremiumUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName?: string;
  onUpgrade: () => void;
}

export default function PremiumUpgradeModal({
  isOpen,
  onClose,
  featureName = "Premium Feature",
  onUpgrade
}: PremiumUpgradeModalProps) {
  if (!isOpen) return null;

  const benefits = [
    {
      title: "Unlimited AI Kinesiology Coach",
      desc: "24/7 personal coaching, instant workout generation & biomechanical advice.",
      icon: Sparkles,
      color: "text-[#F4D06F] bg-[#D4AF37]/15 border-[#D4AF37]/30"
    },
    {
      title: "Full 90-Day Challenge & Belly Fat Shred",
      desc: "Specialized daily core sculpting protocols, fat burning splits & certificates.",
      icon: Zap,
      color: "text-[#E53935] bg-[#E53935]/15 border-[#E53935]/30"
    },
    {
      title: "Complete Athlete Performance Desk",
      desc: "Biometric hydration desks, weight trajectory graphs, habit trackers & weekly reports.",
      icon: Activity,
      color: "text-blue-400 bg-blue-500/15 border-blue-500/30"
    },
    {
      title: "HD Exercise Video Demonstration Vault",
      desc: "500+ HD kinetic movement guides with slow-mo form cues for maximum gains.",
      icon: Video,
      color: "text-purple-400 bg-purple-500/15 border-purple-500/30"
    },
    {
      title: "Localized Macro & Meal Matrix",
      desc: "Exact protein, carbohydrate & healthy fat balances tailored to your exact goal.",
      icon: Heart,
      color: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30"
    }
  ];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 backdrop-blur-md"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 20 }}
          transition={{ type: "spring", damping: 25, stiffness: 280 }}
          className="relative w-full max-w-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl shadow-2xl overflow-hidden z-10 my-auto"
        >
          {/* Header Banner (Intentional Dark Showcase Banner) */}
          <div className="relative p-6 sm:p-8 bg-gradient-to-br from-[#0B0B0F] via-[#121216] to-red-950/60 text-white overflow-hidden border-b border-[var(--border)] dark:border-neutral-800">
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#E53935]/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

            <button
              onClick={onClose}
              className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[var(--text-muted)] dark:text-neutral-300 hover:text-white transition-all cursor-pointer border border-[var(--border)] dark:border-white/10"
              aria-label="Close Upgrade Modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E53935]/20 border border-[#E53935]/30 text-[#E53935] text-[10px] font-mono font-black uppercase tracking-widest mb-3">
              <Lock className="w-3 h-3 text-[#E53935]" />
              <span>Premium Access Required</span>
            </div>

            <h3 className="text-2xl sm:text-3xl font-display font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
              Unlock <span className="text-[#E53935]">AlexFitnessHub</span> Premium
            </h3>

            <p className="text-xs sm:text-sm text-[var(--text-muted)] dark:text-neutral-300 mt-2 leading-relaxed">
              You selected <strong className="text-[#8A6508] dark:text-[#F4D06F]">{featureName}</strong>, an exclusive feature available exclusively on active Premium plans.
            </p>
          </div>

          {/* Benefits Section */}
          <div className="p-6 sm:p-8 space-y-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
            <h4 className="text-xs font-mono font-black uppercase tracking-wider text-[#555555] dark:text-neutral-400">
              PREMIUM ATHLETE MEMBERSHIP BENEFITS
            </h4>

            <div className="grid gap-3">
              {benefits.map((b, idx) => {
                const Icon = b.icon;
                return (
                  <div 
                    key={idx}
                    className="p-3.5 sm:p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-start gap-3.5 hover:border-[#E53935]/50 transition-all"
                  >
                    <div className={`p-2.5 rounded-xl border shrink-0 ${b.color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h5 className="text-xs sm:text-sm font-bold text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-1.5">
                        {b.title}
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      </h5>
                      <p className="text-[11px] sm:text-xs text-[#555555] dark:text-neutral-400 mt-0.5 leading-relaxed font-sans">
                        {b.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Modal Footer / CTA */}
          <div className="p-5 sm:p-6 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition-all cursor-pointer text-center"
            >
              Maybe Later
            </button>

            <button
              onClick={onUpgrade}
              className="w-full sm:w-auto min-h-[44px] flex-1 px-6 py-3.5 bg-gradient-to-r from-[#E53935] to-[#C62828] hover:from-[#C62828] hover:to-[#B71C1C] text-white text-xs font-black uppercase tracking-wider rounded-2xl shadow-lg hover:shadow-red-600/30 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Crown className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F]" />
              <span>Upgrade to Premium</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
