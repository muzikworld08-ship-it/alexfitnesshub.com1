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
      className="fixed right-0 top-[58%] -translate-y-1/2 z-20 w-[22px] h-[64px] rounded-[32px_0_0_32px] bg-[#0B0B10]/65 backdrop-blur-sm border-y border-l border-[#E53935]/60 text-white shadow-[0_0_12px_rgba(229,57,53,0.2)] flex flex-col items-center justify-center gap-1 hover:bg-[#161620]/90 active:scale-95 transition cursor-pointer"
    >
      <MessageCircle className="w-3.5 h-3.5 text-white" strokeWidth={2.2} />
      {unreadCount > 0 && (
        <span
          aria-label={`${unreadCount} unread messages`}
          className="w-1.5 h-1.5 rounded-full bg-[#E53935]"
        />
      )}
    </button>
  );
}

export default React.memo(ChatEdgeTab);
