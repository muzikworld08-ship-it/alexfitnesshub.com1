import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, Check, MessageCircle } from "lucide-react";
import { useApp } from "../context/AppContext";
import { PopupMessageType, PopupTestimonial } from "../types";
import { samplePopupTestimonials } from "../data/sampleTestimonials";
import {
  CAMERA_ACTIVE_EVENT,
  CARDIO_LIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCameraActive,
  isCardioLiveActive,
  isWorkoutFocusActive
} from "../utils/workoutFocusSignal";

const MIN_POPUP_POOL_SIZE = 8;
const RANDOM_MINUTES_AGO_OPTIONS = [
  "2 minutes ago",
  "4 minutes ago",
  "6 minutes ago",
  "9 minutes ago",
  "12 minutes ago",
  "15 minutes ago",
  "18 minutes ago",
  "23 minutes ago"
];

const SUPPRESSED_VIEWS = new Set([
  "admin",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "onboarding",
  "forgot-password",
  "cardio",
  "form-check",
  "camera"
]);

const getInitials = (name: string) => {
  return (name || "AF").trim().substring(0, 2).toUpperCase();
};

const getRandomBgColor = (name: string) => {
  const colors = [
    "bg-emerald-600 text-white",
    "bg-sky-600 text-white",
    "bg-indigo-600 text-white",
    "bg-purple-600 text-white",
    "bg-amber-600 text-white",
    "bg-rose-600 text-white",
    "bg-teal-600 text-white"
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) {
    sum += name.charCodeAt(i);
  }
  return colors[sum % colors.length];
};

function inferMessageType(item: PopupTestimonial): PopupMessageType {
  if (item.messageType) return item.messageType;
  const hay = `${item.action || ""} ${item.review || ""}`.toLowerCase();
  if (hay.includes("upgraded") || hay.includes("unlocked") || hay.includes("premium")) {
    return "upgrade";
  }
  if (hay.includes("badge") || hay.includes("streak") || hay.includes("personal best") || hay.includes("milestone")) {
    return "milestone";
  }
  if (hay.includes("completed") || hay.includes("finished") || hay.includes("workout") || hay.includes("run")) {
    return "workout_completed";
  }
  if (hay.includes("joined") || hay.includes("started") || hay.includes("signed up") || hay.includes("enrolled")) {
    return "joined";
  }
  return "review";
}

function getMessageTypeLabel(type: PopupMessageType): string {
  switch (type) {
    case "joined":
      return "Member Joined";
    case "workout_completed":
      return "Workout Done";
    case "milestone":
      return "Milestone";
    case "upgrade":
      return "Pro Upgrade";
    default:
      return "Verified";
  }
}

function shuffleWithoutConsecutiveRepeat(
  items: PopupTestimonial[],
  lastShownId: string | null
): PopupTestimonial[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (copy.length > 1 && lastShownId && copy[0].id === lastShownId) {
    const swapIdx = 1 + Math.floor(Math.random() * (copy.length - 1));
    [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
  }
  return copy;
}

function pickRandomizedTimeLabel(item: PopupTestimonial): string {
  const raw = (item.timeText || "").trim().toLowerCase();
  if (raw && /\d+\s*min/i.test(raw)) {
    return item.timeText as string;
  }
  return RANDOM_MINUTES_AGO_OPTIONS[
    Math.floor(Math.random() * RANDOM_MINUTES_AGO_OPTIONS.length)
  ];
}

type PositionType = "below-header-left" | "below-header-right" | "bottom-left";

const getPositionClasses = (): string => {
  return "bottom-[calc(72px+env(safe-area-inset-bottom,0px))] left-3 md:bottom-6 md:left-6";
};

interface TestimonialPopupProps {
  isAuthOpen?: boolean;
}

export const TestimonialPopup: React.FC<TestimonialPopupProps> = ({ isAuthOpen = false }) => {
  const { popupTestimonials, user, currentView } = useApp();
  const [currentReview, setCurrentReview] = useState<PopupTestimonial | null>(null);
  const [displayTimeLabel, setDisplayTimeLabel] = useState<string>("4 minutes ago");
  const [isVisible, setIsVisible] = useState(false);
  const [status, setStatus] = useState<"idle" | "showing" | "waiting">("idle");
  const [currentPosition, setCurrentPosition] = useState<PositionType>("bottom-left");
  const [signalSuppressed, setSignalSuppressed] = useState<boolean>(
    () => isWorkoutFocusActive() || isCardioLiveActive() || isCameraActive()
  );

  const queueRef = useRef<PopupTestimonial[]>([]);
  const indexRef = useRef<number>(0);
  const lastShownIdRef = useRef<string | null>(null);

  useEffect(() => {
    const syncSuppression = () => {
      const path = typeof window !== "undefined" ? window.location.pathname.toLowerCase() : "";
      const isRestrictedPath =
        path.includes("/admin") || path.includes("/login") || path.includes("/cardio");
      setSignalSuppressed(
        isWorkoutFocusActive() ||
          isCardioLiveActive() ||
          isCameraActive() ||
          isRestrictedPath
      );
    };
    syncSuppression();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncSuppression as EventListener);
    window.addEventListener(CARDIO_LIVE_EVENT, syncSuppression as EventListener);
    window.addEventListener(CAMERA_ACTIVE_EVENT, syncSuppression as EventListener);
    window.addEventListener("popstate", syncSuppression);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncSuppression as EventListener);
      window.removeEventListener(CARDIO_LIVE_EVENT, syncSuppression as EventListener);
      window.removeEventListener(CAMERA_ACTIVE_EVENT, syncSuppression as EventListener);
      window.removeEventListener("popstate", syncSuppression);
    };
  }, []);

  const isGetStartedView = !user && (!currentView || currentView === "home" || currentView === "welcome");
  const isRouteSuppressed = SUPPRESSED_VIEWS.has(currentView || "") || isAuthOpen || isGetStartedView;
  const isSuppressed = signalSuppressed || isRouteSuppressed;

  // Build shuffled pool of >= 8 active published popup messages
  const activePool = useMemo(() => {
    const nowMs = Date.now();
    const dbEnabled = (popupTestimonials || []).filter((r) => {
      if (r.status !== "enabled") return false;
      const t = new Date(r.created_at).getTime();
      return Number.isNaN(t) || t <= nowMs;
    });

    if (dbEnabled.length >= MIN_POPUP_POOL_SIZE) {
      return dbEnabled;
    }

    const existingIds = new Set(dbEnabled.map((r) => r.id));
    const supplements = samplePopupTestimonials.filter(
      (s) => s.status === "enabled" && !existingIds.has(s.id)
    );
    return [...dbEnabled, ...supplements.slice(0, Math.max(0, MIN_POPUP_POOL_SIZE - dbEnabled.length))];
  }, [popupTestimonials]);

  // Immediately hide visible toast if user enters a restricted context (cardio, camera, player, auth, Get Started)
  useEffect(() => {
    if (isSuppressed && isVisible) {
      setIsVisible(false);
      setStatus("waiting");
    }
  }, [isSuppressed, isVisible]);

  const showNextPopup = () => {
    if (activePool.length === 0 || isSuppressed) return;

    if (queueRef.current.length === 0 || indexRef.current >= queueRef.current.length) {
      queueRef.current = shuffleWithoutConsecutiveRepeat(
        activePool,
        lastShownIdRef.current
      );
      indexRef.current = 0;
    }

    let nextReview = queueRef.current[indexRef.current];
    indexRef.current += 1;
    if (
      queueRef.current.length > 1 &&
      nextReview.id === lastShownIdRef.current &&
      indexRef.current < queueRef.current.length
    ) {
      nextReview = queueRef.current[indexRef.current];
      indexRef.current += 1;
    }
    lastShownIdRef.current = nextReview.id;

    setCurrentPosition("bottom-left");
    setDisplayTimeLabel(pickRandomizedTimeLabel(nextReview));
    setCurrentReview(nextReview);
    setIsVisible(true);
  };

  // State-machine timing controller: 4s initial, 5s visible, 30-60s waiting interval
  useEffect(() => {
    if (activePool.length === 0 || isSuppressed) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    if (status === "idle") {
      timer = setTimeout(() => {
        showNextPopup();
        setStatus("showing");
      }, 4000);
    } else if (status === "showing") {
      timer = setTimeout(() => {
        setIsVisible(false);
        setStatus("waiting");
      }, 5000);
    } else if (status === "waiting") {
      const delayMs = 30000 + Math.floor(Math.random() * 30001); // 30s - 60s
      timer = setTimeout(() => {
        showNextPopup();
        setStatus("showing");
      }, delayMs);
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [status, activePool.length, isSuppressed]);

  const handleClose = () => {
    setIsVisible(false);
    setStatus("waiting");
  };

  if (activePool.length === 0 || !currentReview || isSuppressed) return null;

  const msgText = (
    currentReview.action ||
    currentReview.review ||
    "completed a workout"
  ).trim();
  const displayName = (currentReview.name || "Athlete").trim();
  const compactMessage = currentReview.review && currentReview.action
    ? `${currentReview.action}`
    : msgText;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="social-proof-toast"
          initial={{ opacity: 0, x: -24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={`fixed z-30 w-[min(88vw,320px)] min-h-[64px] bg-[#0B0B0F]/88 backdrop-blur-xl rounded-[12px] shadow-[0_10px_28px_rgba(0,0,0,0.55)] border border-[var(--border)] dark:border-white/12 px-2.5 py-2 select-none pointer-events-auto overflow-hidden text-white ${getPositionClasses()}`}
        >
          <div className="flex items-center gap-2.5">
            {/* Left 32px circular messenger icon */}
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0084FF] to-[#00C6FF] flex items-center justify-center shrink-0 shadow-[0_2px_10px_rgba(0,132,255,0.4)]">
              <MessageCircle className="w-4 h-4 text-white fill-white/20" />
            </div>

            {/* Right compact content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[13px] font-bold leading-tight text-white truncate">
                    {displayName}
                  </span>
                  <span
                    className="w-3.5 h-3.5 rounded-full bg-emerald-500 flex items-center justify-center shrink-0"
                    aria-label="Verified"
                  >
                    <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                  </span>
                </div>
                <span className="text-[11px] leading-none text-white/55 whitespace-nowrap shrink-0">
                  {displayTimeLabel}
                </span>
              </div>

              <p className="text-[12px] leading-[1.3] text-white/85 line-clamp-2 mt-0.5">
                {compactMessage}
              </p>
            </div>

            {/* 28px close button */}
            <button
              type="button"
              onClick={handleClose}
              id="close-social-proof"
              aria-label="Close popup notification"
              className="w-7 h-7 min-w-[28px] min-h-[28px] rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10 overflow-hidden">
            <motion.div
              key={currentReview.id}
              initial={{ width: "100%" }}
              animate={{ width: "0%" }}
              transition={{ duration: 5, ease: "linear" }}
              className="h-full bg-gradient-to-r from-[#0084FF] to-emerald-400"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
