import React from "react";
import { ArrowRight, Bell, CheckCircle2, Smartphone, Zap } from "lucide-react";
import Logo from "./Logo";
import { InstallInstructionsContent } from "./InstallAppSheet";

interface InstallAppPageProps {
  setView: (view: string) => void;
}

export default function InstallAppPage({ setView }: InstallAppPageProps) {
  return (
    <div
      id="install-page-root"
      className="min-h-[calc(100dvh-var(--header-h,60px))] w-full bg-[var(--background)] dark:bg-[#050505] text-[var(--text)] dark:text-white px-4 py-6 sm:py-10"
      style={{ paddingBottom: "calc(var(--nav-h, 60px) + env(safe-area-inset-bottom, 0px) + 2rem)" }}
    >
      <div className="max-w-md mx-auto space-y-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <img
              src="/icons/icon-192.png"
              alt="AlexFitnessHub"
              className="w-20 h-20 rounded-[22px] border border-[#D4AF37]/40 shadow-2xl"
            />
          </div>
          <div className="flex justify-center">
            <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
          </div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
            Install AlexFitnessHub
          </h1>
          <p className="text-sm text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
            Add the app to your Home Screen for one-tap launch, full-screen workouts, and daily reminders.
          </p>
        </div>

        <div className="rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-5 space-y-4 shadow-xl">
          <InstallInstructionsContent />
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-3 space-y-1.5">
            <Zap className="w-4 h-4 text-[#D50000] dark:text-[#E53935] mx-auto" />
            <p className="text-xs font-bold text-[var(--text)] dark:text-white">Fast Launch</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-3 space-y-1.5">
            <Smartphone className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F] mx-auto" />
            <p className="text-xs font-bold text-[var(--text)] dark:text-white">Full Screen</p>
          </div>
          <div className="rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-3 space-y-1.5">
            <Bell className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mx-auto" />
            <p className="text-xs font-bold text-[var(--text)] dark:text-white">Reminders</p>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.03] border border-[var(--border)] dark:border-white/10 p-4 space-y-2 text-xs text-[var(--text-muted)] dark:text-neutral-300">
          <p className="font-bold text-[var(--text)] dark:text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>No app store download required</span>
          </p>
          <p className="leading-relaxed">
            Works on Android Chrome, iPhone &amp; iPad Safari (iOS 16.4+ supports Home Screen notifications), and desktop browsers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setView("home")}
          className="w-full min-h-[46px] rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-neutral-200/70 dark:hover:bg-white/[0.14] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <span>Continue to AlexFitnessHub</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
