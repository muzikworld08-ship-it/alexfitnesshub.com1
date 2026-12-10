import React, { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setShowReconnected(false), 3200);
    };
    const handleOffline = () => {
      if (timer) clearTimeout(timer);
      setShowReconnected(false);
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline && !showReconnected) return null;

  if (isOnline && showReconnected) {
    return (
      <div
        id="online-restored-banner"
        role="status"
        className="fixed bottom-22 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-emerald-500/40 px-3.5 py-2 text-xs font-semibold text-[#171717] dark:text-white shadow-xl"
      >
        <div className="w-2 h-2 rounded-full bg-emerald-500" />
        <Wifi className="w-4 h-4 text-emerald-500 shrink-0" />
        <span>Back online — Ready to sync</span>
      </div>
    );
  }

  return (
    <div
      id="offline-status-banner"
      role="status"
      className="fixed bottom-22 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#D4AF37]/50 px-3.5 py-2 text-xs font-semibold text-[#171717] dark:text-white shadow-xl"
    >
      <div className="w-2 h-2 rounded-full bg-[#D4AF37] animate-pulse" />
      <WifiOff className="w-4 h-4 text-[#D4AF37] shrink-0" />
      <span>Offline Mode — Cached workout shell active</span>
    </div>
  );
};
