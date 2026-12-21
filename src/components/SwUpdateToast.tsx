import React, { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

const RELOAD_GUARD_KEY = "afh_sw_update_reloaded";

export const SwUpdateToast: React.FC = () => {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handleUpdateEvent = (event: Event) => {
      const custom = event as CustomEvent<{ worker?: ServiceWorker }>;
      const worker = custom.detail?.worker;
      if (worker) {
        setWaitingWorker(worker);
        setDismissed(false);
      }
    };

    const existing = (window as any).__AFH_WAITING_SW__ as ServiceWorker | undefined;
    if (existing) {
      setWaitingWorker(existing);
    }

    window.addEventListener("afh:sw-update-available", handleUpdateEvent);
    return () => {
      window.removeEventListener("afh:sw-update-available", handleUpdateEvent);
    };
  }, []);

  const handleApplyUpdate = () => {
    if (!waitingWorker) return;
    try {
      if (sessionStorage.getItem(RELOAD_GUARD_KEY) === "1") {
        setDismissed(true);
        return;
      }
      sessionStorage.setItem(RELOAD_GUARD_KEY, "1");
    } catch {}

    const onControllerChange = () => {
      window.location.reload();
    };
    navigator.serviceWorker?.addEventListener("controllerchange", onControllerChange, { once: true });
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  if (!waitingWorker || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 md:bottom-5 right-4 z-[90] max-w-xs w-[calc(100vw-2rem)] rounded-2xl bg-[var(--surface)] dark:bg-[#14141A] border border-[var(--border)] dark:border-white/15 p-3.5 shadow-2xl flex items-center gap-3 text-[var(--text)] dark:text-white"
    >
      <div className="w-9 h-9 rounded-xl bg-[#E53935]/15 border border-[#E53935]/40 text-[#E53935] flex items-center justify-center shrink-0">
        <RefreshCw className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[var(--text)] dark:text-white">Update available</p>
        <p className="text-[11px] text-[var(--text-muted)] dark:text-[#A3A3A3]">Tap reload for the latest version.</p>
      </div>
      <button
        type="button"
        onClick={handleApplyUpdate}
        className="min-h-[36px] px-3 rounded-xl bg-[#E53935] hover:bg-[#c62828] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
      >
        Update
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss update notification"
        className="p-1 rounded-lg text-[var(--text-muted)] dark:text-[#A3A3A3] hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export default SwUpdateToast;
