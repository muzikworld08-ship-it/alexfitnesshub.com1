import React, { useEffect, useState } from "react";
import {
  Check,
  Download,
  Smartphone,
  X
} from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { isCapacitorNative } from "../platform/apiClient";
import { isStandalonePWA } from "../utils/iosCompat";

export type InstallPlatformKind =
  | "installed"
  | "ios"
  | "android"
  | "desktop";

export function detectInstallPlatform(): InstallPlatformKind {
  if (typeof window === "undefined") return "desktop";
  if (isCapacitorNative() || isStandalonePWA()) return "installed";

  const ua = (navigator.userAgent || "").toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS) return "ios";
  if (/android/.test(ua)) return "android";
  return "desktop";
}

export const InstallInstructionsContent: React.FC<{
  compact?: boolean;
  onInstalled?: () => void;
}> = ({ compact = false, onInstalled }) => {
  const { isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      const ok = await install();
      if (ok) {
        setJustInstalled(true);
        onInstalled?.();
      }
    } finally {
      setInstalling(false);
    }
  };

  if (isInstalled || justInstalled || isStandalonePWA() || isCapacitorNative()) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center gap-3 text-left">
        <span className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Check className="w-5 h-5" />
        </span>
        <div>
          <p className="text-sm font-bold text-[var(--text)] dark:text-white">App is installed</p>
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
            AlexFitnessHub is installed and ready for full-screen training.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <button
        id="direct-install-btn"
        type="button"
        onClick={handleInstallClick}
        disabled={installing}
        className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer shadow-md"
      >
        {installing ? (
          <>
            <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            <span>Installing...</span>
          </>
        ) : (
          <>
            <Download className="w-4 h-4" />
            <span>Install ALEXFITNESSHUB</span>
          </>
        )}
      </button>

      <div className="p-3.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed space-y-2">
        {isIOS ? (
          <>
            <p className="font-bold text-[var(--text)] dark:text-white text-center">
              How to install on iPhone &amp; iPad (iOS 16.4+ for Push Alerts):
            </p>
            <ol className="list-decimal list-inside space-y-1 text-left">
              <li>Open this page in <strong>Apple Safari</strong> and tap the <strong>Share</strong> icon.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Launch <strong>ALEXFITNESSHUB</strong> from your Home Screen icon to enable iOS notifications.</li>
            </ol>
          </>
        ) : (
          <p className="text-center">
            Tap above to install directly on your Android or desktop device for full-screen access and background reminders.
          </p>
        )}
      </div>
    </div>
  );
};

interface InstallAppSheetProps {
  setView?: (view: string) => void;
}

export default function InstallAppSheet({ setView }: InstallAppSheetProps) {
  const { isInstalled, install } = usePWAInstall();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      if (isCapacitorNative()) return;
      const detail = (e as CustomEvent<{ showSheetFirst?: boolean; forceShow?: boolean }>).detail;
      if (detail?.showSheetFirst || detail?.forceShow) {
        setOpen(true);
        return;
      }
      if (isStandalonePWA() || isInstalled) return;
      // Trigger automatic install directly when possible
      void install().then((ok) => {
        if (!ok) {
          setOpen(true);
        }
      });
    };
    window.addEventListener("afh:open-install-sheet", handleOpen);
    return () => window.removeEventListener("afh:open-install-sheet", handleOpen);
  }, [install, isInstalled]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Install AlexFitnessHub app"
    >
      <div
        className="w-full sm:max-w-md overflow-hidden rounded-t-3xl sm:rounded-3xl bg-[var(--background)] dark:bg-[#0D0D12] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          id="install-sheet-red-header"
          className="bg-gradient-to-r from-[#E53935] via-[#D32F2F] to-[#B71C1C] px-5 py-4 text-white flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="AlexFitnessHub"
              className="w-12 h-12 rounded-2xl border-2 border-white/30 shadow-md shrink-0 bg-black"
            />
            <div className="min-w-0">
              <h2 className="text-base font-black uppercase tracking-tight text-white leading-tight">
                Install App
              </h2>
              <p className="text-xs text-white/90 font-medium mt-0.5 leading-snug">
                1-tap Home Screen access &amp; offline workouts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close install dialog"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className="p-5 space-y-4"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
        >
          <InstallInstructionsContent compact onInstalled={() => setOpen(false)} />
        </div>
      </div>
    </div>
  );
}
