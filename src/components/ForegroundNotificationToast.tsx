import React, { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  refreshDevicePushTokenIfGranted,
  resolveNotificationTargetView,
  saveNativeFcmTokenForUser,
  subscribeForegroundPushMessages
} from "../services/fcmNotificationService";
import { FCM_TOKEN_RECEIVED_EVENT } from "../platform/nativeBridge";
import { hasPaidAccess } from "../utils/accessControl";

interface ToastMessage {
  title: string;
  body: string;
  url?: string;
}

export default function ForegroundNotificationToast({
  setView
}: {
  setView: (view: string) => void;
}) {
  const { user } = useApp();
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    let unsub: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // Keep FCM token fresh on app open without triggering a permission prompt
    void refreshDevicePushTokenIfGranted(user.uid);

    // Persist rotated native FCM tokens automatically when issued by Android/iOS OS
    const handleNativeToken = (e: Event) => {
      const token = (e as CustomEvent<{ token?: string }>).detail?.token;
      if (token && active) {
        void saveNativeFcmTokenForUser(user.uid, token);
      }
    };
    window.addEventListener(FCM_TOKEN_RECEIVED_EVENT, handleNativeToken);

    subscribeForegroundPushMessages((msg) => {
      if (!active) return;
      setToast(msg);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (active) setToast(null);
      }, 6500);
    }).then((fn) => {
      if (!active) fn();
      else unsub = fn;
    });

    return () => {
      active = false;
      window.removeEventListener(FCM_TOKEN_RECEIVED_EVENT, handleNativeToken);
      if (timer) clearTimeout(timer);
      unsub?.();
    };
  }, [user?.uid]);

  if (!toast) return null;

  const handleOpen = () => {
    const url = toast.url;
    setToast(null);
    if (!url) return;
    setView(resolveNotificationTargetView(url, hasPaidAccess(user)));
  };

  return (
    <div
      className="fixed left-3 right-3 sm:left-auto sm:right-4 sm:w-[360px] z-[125] rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[#E53935]/60 p-3.5 shadow-2xl text-[var(--text)] dark:text-white flex items-start gap-3"
      style={{ top: "calc(var(--header-h, 60px) + env(safe-area-inset-top, 0px) + 10px)" }}
      role="status"
      aria-live="polite"
    >
      <span className="w-9 h-9 rounded-xl bg-[#E53935]/20 text-[#E53935] flex items-center justify-center shrink-0">
        <Bell className="w-4 h-4" />
      </span>
      <button
        type="button"
        onClick={handleOpen}
        className="flex-1 min-w-0 text-left cursor-pointer"
      >
        <p className="text-xs font-black text-[var(--text)] dark:text-white truncate">{toast.title}</p>
        {toast.body && (
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5 line-clamp-2">{toast.body}</p>
        )}
      </button>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Dismiss notification"
        className="p-1 text-[var(--text-muted)] dark:text-neutral-400 hover:text-[var(--text)] dark:hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
