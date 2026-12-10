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

  if (variant === "banner") {
    return (
      <>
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
            id="pwa-install-banner-btn"
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#E10600] hover:bg-[#B80500] text-white transition-all shadow-sm cursor-pointer shrink-0"
          >
            {installSuccess ? (
              <>
                <Check className="w-4 h-4" />
                <span>Installed!</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>{isIOS ? "Add to Home Screen" : "Install App"}</span>
              </>
            )}
          </button>
        </div>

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

  if (variant === "compact") {
    return (
      <>
        <button
          onClick={handleInstall}
          id="pwa-install-compact-btn"
          className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-xs font-black uppercase tracking-wider transition-all duration-200 border border-[#E10600] bg-[#E10600] text-white hover:bg-[#B80500] shadow-xs cursor-pointer ${className}`}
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
        className={`inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#242424] shadow-sm hover:shadow-md active:scale-98 cursor-pointer border border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/60 ${className}`}
      >
        <div className="w-5 h-5 rounded-md bg-[#E10600]/15 flex items-center justify-center text-[#E10600]">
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
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto"
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))"
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1C1C1C] p-6 shadow-2xl border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white relative space-y-4 my-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-[#F7F7F7] dark:hover:bg-[#242424] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white transition cursor-pointer"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3">
          <img src="/apple-touch-icon.png" alt="ALEX FITNESS HUB" className="w-12 h-12 rounded-xl shadow-xs border border-[#E5E5E5] dark:border-[#303030]" />
          <div>
            <h3 className="text-sm font-black text-[#171717] dark:text-white uppercase">Install ALEX FITNESS HUB</h3>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">Full-screen App on your iPhone or iPad</p>
          </div>
        </div>

        <div className="space-y-3 pt-2 text-xs text-[#666666] dark:text-[#BDBDBD]">
          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="w-6 h-6 rounded-full bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center font-bold text-xs shrink-0">1</div>
            <div>
              Open in <strong className="text-[#171717] dark:text-white font-bold">Safari</strong> and tap the <strong className="text-[#171717] dark:text-white font-bold inline-flex items-center gap-1">Share <Share2 className="w-3 h-3 text-[#D4AF37] inline" /></strong> button in the browser toolbar.
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="w-6 h-6 rounded-full bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center font-bold text-xs shrink-0">2</div>
            <div>
              Scroll down and select <strong className="text-[#171717] dark:text-white font-bold">"Add to Home Screen"</strong>.
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
            <div className="w-6 h-6 rounded-full bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center font-bold text-xs shrink-0">3</div>
            <div>
              Tap <strong className="text-[#171717] dark:text-white font-bold">Add</strong> at the top right to launch full-screen &amp; enable iOS notifications.
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <button
            onClick={onClose}
            className="w-full py-2.5 min-h-[44px] rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer"
          >
            Got It
          </button>
          <button
            onClick={onMarkInstalled}
            className="w-full py-2 min-h-[40px] rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#666666] dark:text-[#BDBDBD] border border-[#E5E5E5] dark:border-[#303030] font-bold text-[11px] uppercase tracking-wider transition cursor-pointer"
          >
            Already Added To Home Screen
          </button>
        </div>
      </div>
    </div>
  );
};

export default PWAInstallButton;

