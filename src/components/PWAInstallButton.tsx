import React, { useState } from "react";
import { Download, Check, Smartphone } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  className?: string;
  variant?: "primary" | "compact" | "banner";
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = "",
  variant = "primary"
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [installSuccess, setInstallSuccess] = useState(false);
  const [installing, setInstalling] = useState(false);

  // Suppress completely if already installed
  if (isInstalled) {
    return null;
  }

  const handleInstall = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome) {
        setInstallSuccess(true);
        setTimeout(() => setInstallSuccess(false), 3000);
      }
    } finally {
      setInstalling(false);
    }
  };

  // If not installable and not installing, don't show empty component
  if (!isInstallable && !installSuccess && !installing) {
    return null;
  }

  if (variant === "banner") {
    return (
      <div
        id="pwa-install-banner"
        className={`w-full rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/icons/icon-192.png"
            alt="ALEXFITNESSHUB"
            className="w-10 h-10 rounded-xl border border-[#E5E5E5] dark:border-[#303030] shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
              Install ALEXFITNESSHUB App
            </p>
            <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate">
              Full-screen training app &amp; cached offline workouts
            </p>
          </div>
        </div>

        <button
          onClick={handleInstall}
          disabled={installing}
          id="pwa-install-banner-btn"
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#E10600] hover:bg-[#B80500] disabled:opacity-60 text-white transition-all shadow-sm cursor-pointer shrink-0"
        >
          {installSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-200" />
              <span>Installed!</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>{installing ? "Installing..." : "Install App"}</span>
            </>
          )}
        </button>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <button
        onClick={handleInstall}
        disabled={installing}
        id="pwa-install-compact-btn"
        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-200 border border-[#E10600] bg-[#E10600] text-white hover:bg-[#B80500] disabled:opacity-60 shadow-xs cursor-pointer ${className}`}
        title="Install ALEX FITNESS HUB on your device"
      >
        {installSuccess ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-200" />
            <span>Installed!</span>
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5" />
            <span>{installing ? "Installing..." : "Install App"}</span>
          </>
        )}
      </button>
    );
  }

  return (
    <button
      onClick={handleInstall}
      disabled={installing}
      id="pwa-install-btn"
      className={`inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#242424] disabled:opacity-60 shadow-sm hover:shadow-md active:scale-98 cursor-pointer border border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/60 ${className}`}
    >
      <div className="w-5 h-5 rounded-md bg-[#E10600]/15 flex items-center justify-center text-[#E10600]">
        <Smartphone className="w-3.5 h-3.5" />
      </div>
      <span>{installSuccess ? "Installed!" : installing ? "Installing..." : "Install App"}</span>
    </button>
  );
};

export default PWAInstallButton;
