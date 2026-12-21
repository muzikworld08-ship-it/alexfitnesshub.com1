import { useEffect, useState } from "react";
import { isIOSDevice, safeStorageGet, safeStorageSet } from "../utils/iosCompat";
import { isCapacitorNative } from "../platform/apiClient";

export const PWA_INSTALLED_KEY = "afh_pwa_installed";
const LEGACY_PWA_INSTALLED_KEY = "pwa_installed";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface RelatedApplication {
  platform?: string;
  url?: string;
  id?: string;
}

function readInstalledFlag(): boolean {
  try {
    const current = safeStorageGet(PWA_INSTALLED_KEY);
    if (current === "true") return true;
    if (current === "false") return false;
    const legacy = safeStorageGet(LEGACY_PWA_INSTALLED_KEY);
    if (legacy === "true") {
      safeStorageSet(PWA_INSTALLED_KEY, "true");
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function writeInstalledFlag(installed: boolean): void {
  try {
    safeStorageSet(PWA_INSTALLED_KEY, installed ? "true" : "false");
    safeStorageSet(LEGACY_PWA_INSTALLED_KEY, installed ? "true" : "false");
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

export function isAppInstalled(): boolean {
  if (typeof window === "undefined") return false;
  if (isCapacitorNative()) return true;

  try {
    if (typeof window.matchMedia === "function") {
      if (
        window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches ||
        window.matchMedia("(display-mode: minimal-ui)").matches
      ) {
        return true;
      }
    }
  } catch {
    // Ignore matchMedia errors
  }

  try {
    if ((window.navigator as { standalone?: boolean }).standalone === true) {
      return true;
    }
  } catch {
    // Ignore
  }

  try {
    if (typeof document !== "undefined" && document.referrer.startsWith("android-app://")) {
      return true;
    }
  } catch {
    // Ignore
  }

  return readInstalledFlag();
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isAppInstalled());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const verifyInstalled = () => {
      if (isAppInstalled() && !cancelled) {
        setIsInstalled(true);
      }
    };

    verifyInstalled();

    const navWithRelated = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<RelatedApplication[]>;
    };
    if (typeof navWithRelated.getInstalledRelatedApps === "function") {
      navWithRelated
        .getInstalledRelatedApps()
        .then((apps) => {
          if (!cancelled && Array.isArray(apps) && apps.length > 0) {
            writeInstalledFlag(true);
            setIsInstalled(true);
          }
        })
        .catch(() => {
          // Ignore unsupported browser errors
        });
    }

    const queries = ["standalone", "fullscreen", "minimal-ui"]
      .map((mode) =>
        typeof window.matchMedia === "function"
          ? window.matchMedia(`(display-mode: ${mode})`)
          : null
      )
      .filter(Boolean) as MediaQueryList[];

    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches && !cancelled) {
        writeInstalledFlag(true);
        setIsInstalled(true);
      }
    };

    queries.forEach((mq) => {
      if (mq.addEventListener) mq.addEventListener("change", handleMediaChange);
    });

    setIsIOS(isIOSDevice());

    const handleBeforeInstallPrompt = (e: Event) => {
      if (isCapacitorNative()) return;
      try {
        if (
          window.matchMedia("(display-mode: standalone)").matches ||
          window.matchMedia("(display-mode: fullscreen)").matches ||
          window.matchMedia("(display-mode: minimal-ui)").matches ||
          (window.navigator as { standalone?: boolean }).standalone === true ||
          document.referrer.startsWith("android-app://")
        ) {
          return;
        }
      } catch {
        // Continue
      }
      e.preventDefault();
      writeInstalledFlag(false);
      if (!cancelled) {
        setIsInstalled(false);
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      }
    };

    const handleAppInstalled = () => {
      writeInstalledFlag(true);
      if (!cancelled) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      cancelled = true;
      queries.forEach((mq) => {
        if (mq.removeEventListener) mq.removeEventListener("change", handleMediaChange);
      });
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
        writeInstalledFlag(true);
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
    } catch (err) {
      console.warn("[PWA] Install prompt failed or was dismissed:", err);
    }
    return false;
  };

  const markInstalledManually = () => {
    writeInstalledFlag(true);
    setIsInstalled(true);
    setDeferredPrompt(null);
  };

  return {
    isInstallable: !!deferredPrompt && !isInstalled,
    isInstalled,
    isIOS,
    install,
    markInstalledManually,
  };
}
