import { useEffect, useState } from "react";
import { isIOSDevice, isStandalonePWA, safeStorageGet, safeStorageSet } from "../utils/iosCompat";
import { isCapacitorNative } from "../platform/apiClient";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      const stored = safeStorageGet("pwa_installed") === "true";
      return isCapacitorNative() || isStandalonePWA() || stored;
    } catch {
      return false;
    }
  });
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Re-verify Capacitor native shell, standalone mode, and local storage
    const checkIsStandalone = () => {
      const stored = safeStorageGet("pwa_installed") === "true";
      if (isCapacitorNative() || isStandalonePWA() || stored) {
        setIsInstalled(true);
      }
    };

    checkIsStandalone();

    // Listen for media display-mode changes (e.g. user launches or installs PWA)
    const standaloneMediaQuery = typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)")
      : null;
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        safeStorageSet("pwa_installed", "true");
      }
    };

    if (standaloneMediaQuery?.addEventListener) {
      standaloneMediaQuery.addEventListener("change", handleMediaChange);
    }

    // Detect iOS and modern iPadOS devices
    setIsIOS(isIOSDevice());

    const handleBeforeInstallPrompt = (e: Event) => {
      if (isCapacitorNative() || isStandalonePWA()) {
        return;
      }
      e.preventDefault();
      // If the browser fires beforeinstallprompt, the app is not currently installed.
      try {
        safeStorageSet("pwa_installed", "false");
      } catch {}
      setIsInstalled(false);
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      safeStorageSet("pwa_installed", "true");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      if (standaloneMediaQuery?.removeEventListener) {
        standaloneMediaQuery.removeEventListener("change", handleMediaChange);
      }
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        setDeferredPrompt(null);
        try {
          localStorage.setItem("pwa_installed", "true");
        } catch (err) {}
        return true;
      }
    } catch (err) {
      console.warn("[PWA] Install prompt failed or was dismissed:", err);
    }
    return false;
  };

  const markInstalledManually = () => {
    setIsInstalled(true);
    setDeferredPrompt(null);
    try {
      localStorage.setItem("pwa_installed", "true");
    } catch (err) {}
  };

  return {
    isInstallable: !!deferredPrompt && !isInstalled,
    isInstalled,
    isIOS,
    install,
    markInstalledManually
  };
}
