import React, { useState } from "react";
import { Download, Share2, X, Smartphone, Check } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  className?: string;
  variant?: "primary" | "compact" | "banner";
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = "",
  variant = "primary"
}) => {
  const { isInstallable, isInstalled, isIOS, install, markInstalledManually } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);

  // Suppress completely if already installed
  if (isInstalled) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome) {
        setInstallSuccess(true);
        setTimeout(() => setInstallSuccess(false), 3000);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  // If browser does not support install prompt and is not iOS, keep it hidden
  if (!isInstallable && !isIOS) {
    return null;
  }

  if (variant === "compact") {
    return (
      <>
        <button
          onClick={handleInstall}
          id="pwa-install-compact-btn"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-200 border border-neutral-800 bg-[#18181D] text-white hover:bg-[#222229] hover:border-[#D4AF37]/40 shadow-xs cursor-pointer ${className}`}
          title="Install ALEX FITNESS HUB on your device"
        >
          {installSuccess ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>Installed!</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5 text-[#F4D06F]" />
              <span>Install App</span>
            </>
          )}
        </button>

        {showIOSGuide && (
          <IOSGuideModal
            onClose={() => setShowIOSGuide(false)}
            onMarkInstalled={() => {
              markInstalledManually();
              setShowIOSGuide(false);
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <button
        onClick={handleInstall}
        id="pwa-install-btn"
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 bg-[#121216] text-white hover:bg-[#18181D] shadow-sm hover:shadow-md active:scale-98 cursor-pointer border border-neutral-800 hover:border-[#D4AF37]/40 ${className}`}
      >
        <div className="w-5 h-5 rounded-md bg-[#E53935]/15 flex items-center justify-center text-[#E53935]">
          <Smartphone className="w-3.5 h-3.5" />
        </div>
        <span>{isIOS ? "Add to Home Screen" : "Install App"}</span>
      </button>

      {showIOSGuide && (
        <IOSGuideModal
          onClose={() => setShowIOSGuide(false)}
          onMarkInstalled={() => {
            markInstalledManually();
            setShowIOSGuide(false);
          }}
        />
      )}
    </>
  );
};

const IOSGuideModal: React.FC<{ onClose: () => void; onMarkInstalled: () => void }> = ({ onClose, onMarkInstalled }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto animate-in fade-in duration-200"
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))"
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#121216] p-6 shadow-2xl border border-neutral-800 text-white relative space-y-4 my-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-[#18181D] text-neutral-400 hover:text-white transition cursor-pointer"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <img src="/apple-touch-icon.png" alt="ALEX FITNESS HUB" className="w-12 h-12 rounded-xl shadow-xs border border-neutral-800" />
          <div>
            <h3 className="text-sm font-black text-white uppercase">Install ALEX FITNESS HUB</h3>
            <p className="text-xs text-neutral-400">Full-screen App on your iPhone or iPad</p>
          </div>
        </div>

        <div className="space-y-3 pt-2 text-xs text-neutral-300">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#18181D] border border-neutral-800">
            <div className="w-6 h-6 rounded-full bg-[#E53935]/20 text-[#F4D06F] border border-[#E53935]/30 flex items-center justify-center font-bold text-xs shrink-0">1</div>
            <div>
              Open in <strong className="text-white font-bold">Safari</strong> and tap the <strong className="text-white font-bold inline-flex items-center gap-1">Share <Share2 className="w-3 h-3 text-[#F4D06F] inline" /></strong> button in the browser toolbar.
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#18181D] border border-neutral-800">
            <div className="w-6 h-6 rounded-full bg-[#E53935]/20 text-[#F4D06F] border border-[#E53935]/30 flex items-center justify-center font-bold text-xs shrink-0">2</div>
            <div>
              Scroll down and select <strong className="text-white font-bold">"Add to Home Screen"</strong>.
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#18181D] border border-neutral-800">
            <div className="w-6 h-6 rounded-full bg-[#E53935]/20 text-[#F4D06F] border border-[#E53935]/30 flex items-center justify-center font-bold text-xs shrink-0">3</div>
            <div>
              Tap <strong className="text-white font-bold">Add</strong> at the top right to launch full-screen &amp; enable iOS notifications.
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer"
          >
            Got It
          </button>
          <button
            onClick={onMarkInstalled}
            className="w-full py-2 rounded-xl bg-[#18181D] hover:bg-neutral-800 text-neutral-300 border border-neutral-800 font-bold text-[11px] uppercase tracking-wider transition cursor-pointer"
          >
            Already Added To Home Screen
          </button>
        </div>
      </div>
    </div>
  );
};
