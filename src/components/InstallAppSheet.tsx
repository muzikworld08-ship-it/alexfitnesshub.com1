import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X
} from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { isCapacitorNative } from "../platform/apiClient";
import { isIOSDevice, isStandalonePWA, safeCopyToClipboard } from "../utils/iosCompat";

export type InstallPlatformKind =
  | "installed"
  | "ios_safari"
  | "ios_other_browser"
  | "android_in_app"
  | "android_chrome"
  | "desktop";

export function detectInstallPlatform(): InstallPlatformKind {
  if (typeof window === "undefined") return "desktop";
  if (isCapacitorNative() || isStandalonePWA()) return "installed";

  const ua = (navigator.userAgent || "").toLowerCase();
  const isIOS = isIOSDevice();
  const isInApp =
    /fban|fbav|fb_iab|instagram|whatsapp|tiktok|bytedance|musical_ly|snapchat|linkedinapp|micromessenger|line\/|twitter|gsa\//.test(
      ua
    );
  const isAndroid = /android/.test(ua);

  if (isIOS) {
    const isOtherIOSBrowser = /crios|fxios|edgios|opios|duckduckgo/.test(ua) || isInApp;
    const isSafari = /safari/.test(ua) && !isOtherIOSBrowser;
    return isSafari ? "ios_safari" : "ios_other_browser";
  }

  if (isAndroid) {
    return isInApp ? "android_in_app" : "android_chrome";
  }

  return "desktop";
}

export const InstallInstructionsContent: React.FC<{
  compact?: boolean;
  onInstalled?: () => void;
}> = ({ compact = false, onInstalled }) => {
  const { isInstallable, isInstalled, install, markInstalledManually } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  const platform = useMemo<InstallPlatformKind>(() => detectInstallPlatform(), []);
  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/install`;
  }, []);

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

  const handleCopyLink = async () => {
    const target = shareUrl || (typeof window !== "undefined" ? window.location.href : "");
    const ok = await safeCopyToClipboard(target);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  if (isInstalled || platform === "installed" || justInstalled) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/35 p-4 flex items-center gap-3 text-left">
        <span className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Check className="w-5 h-5" />
        </span>
        <div>
          <p className="text-sm font-bold text-[var(--text)] dark:text-white">App is installed</p>
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
            You&apos;re using AlexFitnessHub in app mode.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {/* 1-tap native prompt when browser supports it */}
      {isInstallable && (
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installing}
          className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{installing ? "Opening prompt..." : "Install App"}</span>
        </button>
      )}

      {/* iPhone / iPad Safari */}
      {platform === "ios_safari" && (
        <div className="space-y-2.5 text-left">
          <p className="text-xs font-bold uppercase tracking-wider text-[#8A6508] dark:text-[#F4D06F]">
            iPhone / iPad (Safari)
          </p>
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <span className="w-6 h-6 rounded-full bg-[#D50000]/15 dark:bg-[#E53935]/20 text-[#D50000] dark:text-[#E53935] text-xs font-black flex items-center justify-center shrink-0">
              1
            </span>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Tap the <strong className="text-[var(--text)] dark:text-white inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 text-[#8A6508] dark:text-[#F4D06F] inline" /></strong> button at the bottom of Safari.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <span className="w-6 h-6 rounded-full bg-[#D50000]/15 dark:bg-[#E53935]/20 text-[#D50000] dark:text-[#E53935] text-xs font-black flex items-center justify-center shrink-0">
              2
            </span>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Scroll down and tap <strong className="text-[var(--text)] dark:text-white inline-flex items-center gap-1">Add to Home Screen <PlusSquare className="w-3.5 h-3.5 text-[#8A6508] dark:text-[#F4D06F] inline" /></strong>.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <span className="w-6 h-6 rounded-full bg-[#D50000]/15 dark:bg-[#E53935]/20 text-[#D50000] dark:text-[#E53935] text-xs font-black flex items-center justify-center shrink-0">
              3
            </span>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Tap <strong className="text-[var(--text)] dark:text-white">Add</strong> in the top right. Open the app from your Home Screen for full-screen mode and notifications.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              markInstalledManually();
              onInstalled?.();
            }}
            className="w-full min-h-[40px] rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.1] border border-[var(--border)] dark:border-white/10 text-xs font-semibold text-[var(--text)] dark:text-neutral-200 transition cursor-pointer"
          >
            I already added it
          </button>
        </div>
      )}

      {/* iPhone Chrome / Firefox / In-App Browser */}
      {platform === "ios_other_browser" && (
        <div className="space-y-3 text-left">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 dark:border-amber-400/35 p-3.5 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Open this page in Safari</span>
            </p>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              On iPhone and iPad, apps can only be added to your Home Screen from <strong className="text-[var(--text)] dark:text-white">Safari</strong>. Copy this link, open Safari, paste it, then tap Share &rarr; Add to Home Screen.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#D50000] dark:bg-[#E53935] hover:bg-[#B71C1C] dark:hover:bg-[#c62828] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? "Link copied — open Safari" : "Copy link for Safari"}</span>
          </button>
        </div>
      )}

      {/* Android In-App Browser */}
      {platform === "android_in_app" && (
        <div className="space-y-3 text-left">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 dark:border-amber-400/35 p-3.5 space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Open this page in Chrome</span>
            </p>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              In-app browsers block installation. Tap the menu icon and choose <strong className="text-[var(--text)] dark:text-white">Open in Chrome</strong>, or copy the link below.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#D50000] dark:bg-[#E53935] hover:bg-[#B71C1C] dark:hover:bg-[#c62828] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? "Link copied" : "Copy link for Chrome"}</span>
          </button>
        </div>
      )}

      {/* Android Chrome / Manual fallback */}
      {platform === "android_chrome" && !isInstallable && (
        <div className="space-y-2.5 text-left">
          <p className="text-xs font-bold uppercase tracking-wider text-[#8A6508] dark:text-[#F4D06F]">
            Android (Chrome)
          </p>
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <span className="w-6 h-6 rounded-full bg-[#D50000]/15 dark:bg-[#E53935]/20 text-[#D50000] dark:text-[#E53935] text-xs font-black flex items-center justify-center shrink-0">
              1
            </span>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Tap the <strong className="text-[var(--text)] dark:text-white inline-flex items-center gap-0.5">Menu <MoreVertical className="w-3.5 h-3.5 text-[#8A6508] dark:text-[#F4D06F] inline" /></strong> button in the top right of Chrome.
            </p>
          </div>
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <span className="w-6 h-6 rounded-full bg-[#D50000]/15 dark:bg-[#E53935]/20 text-[#D50000] dark:text-[#E53935] text-xs font-black flex items-center justify-center shrink-0">
              2
            </span>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Tap <strong className="text-[var(--text)] dark:text-white">Install app</strong> or <strong className="text-[var(--text)] dark:text-white">Add to Home screen</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Desktop fallback */}
      {platform === "desktop" && !isInstallable && (
        <div className="space-y-2.5 text-left">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10">
            <Smartphone className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-200 leading-relaxed">
              Look for the install icon in your browser&apos;s address bar, or open this link on your phone to add AlexFitnessHub to your Home Screen.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="w-full min-h-[42px] px-4 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.07] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/12 text-[var(--text)] dark:text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? "Install link copied" : "Copy install link"}</span>
          </button>
        </div>
      )}
    </div>
  );
};

interface InstallAppSheetProps {
  setView?: (view: string) => void;
}

export default function InstallAppSheet({ setView }: InstallAppSheetProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => {
      if (isCapacitorNative() || isStandalonePWA()) return;
      setOpen(true);
    };
    window.addEventListener("afh:open-install-sheet", handleOpen);
    return () => window.removeEventListener("afh:open-install-sheet", handleOpen);
  }, []);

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
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--background)] dark:bg-[#0D0D12] border border-[var(--border)] dark:border-white/15 p-5 space-y-4 text-[var(--text)] dark:text-white shadow-2xl"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/icon-192.png"
              alt="AlexFitnessHub"
              className="w-12 h-12 rounded-2xl border border-[var(--border)] dark:border-white/15 shrink-0"
            />
            <div>
              <h2 className="text-base font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                Install App
              </h2>
              <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300">
                Fast full-screen access from your Home Screen.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close install dialog"
            className="w-9 h-9 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-neutral-200/70 dark:hover:bg-white/[0.15] text-[var(--text-muted)] dark:text-neutral-300 hover:text-[var(--text)] dark:hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <InstallInstructionsContent compact onInstalled={() => setOpen(false)} />

        {setView && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setView("install");
            }}
            className="w-full text-center text-xs font-semibold text-[var(--text-muted)] dark:text-neutral-400 hover:text-[var(--text)] dark:hover:text-white transition cursor-pointer pt-1"
          >
            Open full install guide
          </button>
        )}
      </div>
    </div>
  );
}
