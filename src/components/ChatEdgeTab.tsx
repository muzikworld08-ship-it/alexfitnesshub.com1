import React, { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { useAuthUser } from "../context/AppContext";
import {
  CAMERA_ACTIVE_EVENT,
  CARDIO_LIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCameraActive,
  isCardioLiveActive,
  isWorkoutFocusActive
} from "../utils/workoutFocusSignal";
import {
  openTawkSupportChat,
  setupTawkHiddenBubbleHooks,
  TAWK_UNREAD_EVENT
} from "../utils/tawkMobilePosition";

interface ChatEdgeTabProps {
  currentView: string;
}

const AUTH_AND_HIDDEN_VIEWS = new Set([
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "onboarding",
  "start",
  "admin",
  "coach"
]);

function ChatEdgeTab({ currentView }: ChatEdgeTabProps) {
  const { user } = useAuthUser();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(() => isWorkoutFocusActive());
  const [isCardioLive, setIsCardioLive] = useState<boolean>(() => isCardioLiveActive());
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(() => isCameraActive());

  useEffect(() => {
    const cleanupHooks = setupTawkHiddenBubbleHooks();

    const syncWorkout = () => setIsWorkoutActive(isWorkoutFocusActive());
    const syncCardio = () => setIsCardioLive(isCardioLiveActive());
    const syncCamera = () => setIsCameraOpen(isCameraActive());
    const onUnread = (e: Event) => {
      const detail = (e as CustomEvent<{ count?: number }>).detail;
      setUnreadCount(Number(detail?.count) || 0);
    };

    window.addEventListener(WORKOUT_FOCUS_EVENT, syncWorkout);
    window.addEventListener(CARDIO_LIVE_EVENT, syncCardio);
    window.addEventListener(CAMERA_ACTIVE_EVENT, syncCamera);
    window.addEventListener(TAWK_UNREAD_EVENT, onUnread);

    return () => {
      cleanupHooks();
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncWorkout);
      window.removeEventListener(CARDIO_LIVE_EVENT, syncCardio);
      window.removeEventListener(CAMERA_ACTIVE_EVENT, syncCamera);
      window.removeEventListener(TAWK_UNREAD_EVENT, onUnread);
    };
  }, []);

  const isStartPath =
    typeof window !== "undefined" &&
    window.location.pathname.replace(/\/+$/, "").startsWith("/start");
  const isGetStarted = !user && currentView === "home";
  const shouldHide =
    isGetStarted ||
    isStartPath ||
    AUTH_AND_HIDDEN_VIEWS.has(currentView) ||
    isCardioLive ||
    isWorkoutActive ||
    isCameraOpen;

  if (shouldHide) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => openTawkSupportChat()}
      aria-label="Open support chat"
      title="Support Chat"
      data-edge-tab="tawk-support"
      className="fixed right-0 z-20 w-[26px] h-[68px] rounded-[34px_0_0_34px] bg-[#E10600] text-white shadow-md flex flex-col items-center justify-center gap-1 hover:opacity-95 active:scale-95 transition cursor-pointer"
      style={{
        bottom: "calc(var(--nav-h, 3.75rem) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 1.25rem)"
      }}
    >
      <MessageCircle className="w-4 h-4 text-white" strokeWidth={2.2} />
      {unreadCount > 0 && (
        <span
          aria-label={`${unreadCount} unread messages`}
          className="w-2 h-2 rounded-full bg-white"
        />
      )}
    </button>
  );
}

export default React.memo(ChatEdgeTab);
